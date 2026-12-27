/* eslint-disable react/prop-types */
import { createContext, useCallback, useEffect, useRef, useState } from "react";
import {
  API_KEY_STORAGE_KEY,
  AVAILABLE_MODELS,
  DEFAULT_MODEL,
  getStoredApiKey,
  parseGeminiError,
  streamGeminiResponse,
} from "../config/gemini";

export const Context = createContext();

const CONVERSATIONS_KEY = "gemini_clone_conversations";
const THEME_KEY = "gemini_clone_theme";
const MODEL_KEY = "gemini_clone_model";

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveConversationsSafe(conversations) {
  try {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
  } catch {
    try {
      const stripped = conversations.map((conv) => ({
        ...conv,
        history: (conv.history || []).map((msg) => {
          const rest = { ...msg };
          delete rest.image;
          delete rest.audio;
          return rest;
        }),
      }));
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore storage failures
    }
  }
}

function makeId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeTitle(text, hasImage, hasAudio) {
  const clean = (text || "").trim().replace(/\s+/g, " ");
  if (!clean) {
    if (hasAudio) return "Voice message";
    if (hasImage) return "Image prompt";
    return "New chat";
  }
  return clean.length > 28 ? `${clean.slice(0, 28)}...` : clean;
}

const ContextProvider = ({ children }) => {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [history, setHistory] = useState([]);
  const [conversations, setConversations] = useState(() =>
    loadJson(CONVERSATIONS_KEY, [])
  );
  const [currentConvID, setCurrentConvID] = useState(null);
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
      return window.matchMedia?.("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    } catch {
      return "light";
    }
  });
  const [model, setModel] = useState(() => {
    try {
      const saved = localStorage.getItem(MODEL_KEY);
      if (saved && AVAILABLE_MODELS.some((m) => m.id === saved)) {
        return saved;
      }
      return DEFAULT_MODEL;
    } catch {
      return DEFAULT_MODEL;
    }
  });
  const [customApiKey, setCustomApiKeyState] = useState(() => getStoredApiKey());
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [activeModal, setActiveModal] = useState(null);

  const abortRef = useRef(null);
  const activeRunIdRef = useRef(0);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(MODEL_KEY, model);
    } catch {
      // ignore
    }
  }, [model]);

  useEffect(() => {
    saveConversationsSafe(conversations);
  }, [conversations]);

  const setCustomApiKey = useCallback((value) => {
    const trimmed = (value || "").trim();
    setCustomApiKeyState(trimmed);
    try {
      if (trimmed) {
        localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
      } else {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const upsertConversation = useCallback((convId, convHistory, titleFallback) => {
    if (!convId || !Array.isArray(convHistory) || convHistory.length === 0) {
      return;
    }
    const cleanHistory = convHistory.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      image: m.image || null,
      audio: m.audio || null,
      isError: Boolean(m.isError),
      errorCode: m.errorCode || null,
      timestamp: m.timestamp || Date.now(),
    }));
    const firstUser = cleanHistory.find((m) => m.role === "user");
    const title = makeTitle(
      firstUser?.content || titleFallback,
      Boolean(firstUser?.image),
      Boolean(firstUser?.audio)
    );

    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === convId);
      const updatedItem = {
        id: convId,
        name: title,
        history: cleanHistory,
        updatedAt: Date.now(),
      };
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = updatedItem;
        next.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        return next;
      }
      return [updatedItem, ...prev];
    });
  }, []);

  const stopGeneration = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    activeRunIdRef.current += 1;
    setLoading(false);
    setHistory((prev) =>
      prev.map((msg) => (msg.isLoading ? { ...msg, isLoading: false } : msg))
    );
  }, []);

  const newchat = useCallback(() => {
    stopGeneration();
    setHistory([]);
    setShowResult(false);
    setCurrentConvID(null);
    setInput("");
    setMobileSidebarOpen(false);
  }, [stopGeneration]);

  const loadConversation = useCallback(
    (id) => {
      stopGeneration();
      const conv = conversations.find((c) => c.id === id);
      if (conv) {
        setHistory(conv.history || []);
        setShowResult(true);
        setCurrentConvID(id);
        setMobileSidebarOpen(false);
      }
    },
    [conversations, stopGeneration]
  );

  const deleteConversation = useCallback(
    (id) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (currentConvID === id) {
        stopGeneration();
        setHistory([]);
        setShowResult(false);
        setCurrentConvID(null);
      }
    },
    [currentConvID, stopGeneration]
  );

  const clearAllConversations = useCallback(() => {
    stopGeneration();
    setConversations([]);
    setHistory([]);
    setShowResult(false);
    setCurrentConvID(null);
  }, [stopGeneration]);

  const onsent = useCallback(
    async (promptOverride, options = {}) => {
      if (loading) return;

      const textPrompt = (
        promptOverride !== undefined ? promptOverride : input
      ).trim();
      const image = options.image || null;
      const audio = options.audio || null;

      if (!textPrompt && !image && !audio) return;

      const baseHistory = options.startFresh ? [] : history;
      const convId = options.startFresh ? makeId() : currentConvID || makeId();

      if (options.startFresh || !currentConvID) {
        setCurrentConvID(convId);
      }

      const userMessage = {
        id: makeId(),
        role: "user",
        content: textPrompt,
        image,
        audio,
        timestamp: Date.now(),
      };
      const assistantId = makeId();
      const placeholderMessage = {
        id: assistantId,
        role: "model",
        content: "",
        isLoading: true,
        timestamp: Date.now(),
      };

      const optimisticHistory = [...baseHistory, userMessage, placeholderMessage];
      setHistory(optimisticHistory);
      setShowResult(true);
      setLoading(true);
      if (promptOverride === undefined || options.clearInput) {
        setInput("");
      }

      const runId = ++activeRunIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const fullText = await streamGeminiResponse({
          prompt: textPrompt,
          history: baseHistory,
          model,
          image,
          audio,
          apiKey: customApiKey || undefined,
          signal: controller.signal,
          onChunk: (_chunk, accumulated) => {
            if (activeRunIdRef.current !== runId) return;
            setHistory((prev) =>
              prev.map((msg) =>
                msg.id === assistantId
                  ? { ...msg, content: accumulated, isLoading: false }
                  : msg
              )
            );
          },
        });

        if (activeRunIdRef.current !== runId) return;

        const finalAssistantMessage = {
          id: assistantId,
          role: "model",
          content: fullText || (controller.signal.aborted ? "" : "No response received."),
          isLoading: false,
          isError: false,
          timestamp: Date.now(),
        };

        const finalHistory = [...baseHistory, userMessage, finalAssistantMessage];
        setHistory(finalHistory);
        upsertConversation(convId, finalHistory, textPrompt);
      } catch (err) {
        if (activeRunIdRef.current !== runId) return;
        const parsed = parseGeminiError(err);
        const errMsg = {
          id: assistantId,
          role: "model",
          content: parsed.message,
          isLoading: false,
          isError: true,
          errorCode: parsed.code,
          timestamp: Date.now(),
        };
        const finalHistory = [...baseHistory, userMessage, errMsg];
        setHistory(finalHistory);
        upsertConversation(convId, finalHistory, textPrompt);
      } finally {
        if (activeRunIdRef.current === runId) {
          setLoading(false);
          abortRef.current = null;
        }
      }
    },
    [loading, input, history, currentConvID, model, customApiKey, upsertConversation]
  );

  const retryLastMessage = useCallback(() => {
    if (loading || history.length < 2) return;
    const last = history[history.length - 1];
    const prevUser = history[history.length - 2];
    if (!last?.isError || prevUser?.role !== "user") return;

    const trimmedHistory = history.slice(0, -2);
    const convId = currentConvID || makeId();
    setCurrentConvID(convId);

    const retryUser = { ...prevUser, timestamp: Date.now() };
    const assistantId = makeId();
    const placeholder = {
      id: assistantId,
      role: "model",
      content: "",
      isLoading: true,
      timestamp: Date.now(),
    };

    setHistory([...trimmedHistory, retryUser, placeholder]);
    setLoading(true);

    const runId = ++activeRunIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    streamGeminiResponse({
      prompt: retryUser.content,
      history: trimmedHistory,
      model,
      image: retryUser.image || null,
      audio: retryUser.audio || null,
      apiKey: customApiKey || undefined,
      signal: controller.signal,
      onChunk: (_chunk, accumulated) => {
        if (activeRunIdRef.current !== runId) return;
        setHistory((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? { ...msg, content: accumulated, isLoading: false }
              : msg
          )
        );
      },
    })
      .then((fullText) => {
        if (activeRunIdRef.current !== runId) return;
        const doneMsg = {
          id: assistantId,
          role: "model",
          content: fullText || "No response received.",
          isLoading: false,
          isError: false,
          timestamp: Date.now(),
        };
        const finalHistory = [...trimmedHistory, retryUser, doneMsg];
        setHistory(finalHistory);
        upsertConversation(convId, finalHistory, retryUser.content);
      })
      .catch((err) => {
        if (activeRunIdRef.current !== runId) return;
        const parsed = parseGeminiError(err);
        const errMsg = {
          id: assistantId,
          role: "model",
          content: parsed.message,
          isLoading: false,
          isError: true,
          errorCode: parsed.code,
          timestamp: Date.now(),
        };
        const finalHistory = [...trimmedHistory, retryUser, errMsg];
        setHistory(finalHistory);
        upsertConversation(convId, finalHistory, retryUser.content);
      })
      .finally(() => {
        if (activeRunIdRef.current === runId) {
          setLoading(false);
          abortRef.current = null;
        }
      });
  }, [loading, history, currentConvID, model, customApiKey, upsertConversation]);

  const contextValue = {
    input,
    setInput,
    loading,
    showResult,
    onsent,
    newchat,
    stopGeneration,
    retryLastMessage,
    history,
    conversations,
    currentConvID,
    loadConversation,
    deleteConversation,
    clearAllConversations,
    theme,
    toggleTheme,
    model,
    setModel,
    availableModels: AVAILABLE_MODELS,
    customApiKey,
    setCustomApiKey,
    hasCustomKey: Boolean(customApiKey),
    mobileSidebarOpen,
    setMobileSidebarOpen,
    activeModal,
    setActiveModal,
  };

  return <Context.Provider value={contextValue}>{children}</Context.Provider>;
};

export default ContextProvider;
