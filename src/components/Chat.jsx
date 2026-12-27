import { useContext, useEffect, useRef, useState } from "react";
import { assets } from "../assets/assets";
import { Context } from "../context/Context";
import { parseGeminiError, transcribeAudioWithGemini } from "../config/gemini";
import MarkdownRenderer from "./MarkdownRenderer";

const SUGGESTION_CARDS = [
  {
    text: "Suggest beautiful places to see on an upcoming road trip",
    icon: assets.compass_icon,
  },
  {
    text: "Briefly summarize this concept: urban planning",
    icon: assets.bulb_icon,
  },
  {
    text: "Brainstorm team bonding activities for our work retreat",
    icon: assets.message_icon,
  },
  {
    text: "Tell me about React js and React native",
    icon: assets.code_icon,
  },
];

/* eslint-disable react/prop-types */
function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <button
      type="button"
      className="msg-action-btn"
      onClick={handleCopy}
      title="Copy response"
      aria-label="Copy response"
    >
      {copied ? "Copied ✓" : "Copy"}
    </button>
  );
}

function formatSeconds(sec) {
  const mins = Math.floor(sec / 60);
  const secs = sec % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

function Chat() {
  const {
    input,
    setInput,
    loading,
    showResult,
    onsent,
    stopGeneration,
    retryLastMessage,
    history,
    theme,
    toggleTheme,
    model,
    availableModels,
    customApiKey,
    hasCustomKey,
    setMobileSidebarOpen,
    setActiveModal,
  } = useContext(Context);

  const [attachedImage, setAttachedImage] = useState(null);
  const [attachedAudio, setAttachedAudio] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);

  const resultBoxRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerRef = useRef(null);
  const discardRecordingRef = useRef(false);

  const activeModelLabel =
    availableModels.find((m) => m.id === model)?.label || model;

  useEffect(() => {
    if (resultBoxRef.current) {
      resultBoxRef.current.scrollTop = resultBoxRef.current.scrollHeight;
    }
  }, [history]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        discardRecordingRef.current = true;
        mediaRecorderRef.current.stop();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleSend = () => {
    if (loading || transcribing) return;
    if (!input.trim() && !attachedImage && !attachedAudio) return;
    const img = attachedImage;
    const aud = attachedAudio;
    setAttachedImage(null);
    setAttachedAudio(null);
    onsent(undefined, { image: img, audio: aud, clearInput: true });
  };

  const handleSuggestionClick = (promptText) => {
    onsent(promptText, { startFresh: true });
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      alert("Please choose an image smaller than 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      if (commaIdx !== -1) {
        setAttachedImage({
          mimeType: file.type,
          data: result.slice(commaIdx + 1),
          previewUrl: result,
          name: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const stopStreamTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      alert("Voice recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const supportedType = preferredTypes.find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      discardRecordingRef.current = false;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        stopStreamTracks();
        setIsRecording(false);

        if (discardRecordingRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const rawMime = recorder.mimeType || "audio/webm";
        const cleanMime = rawMime.split(";")[0];
        const blob = new Blob(audioChunksRef.current, { type: cleanMime });
        audioChunksRef.current = [];

        if (blob.size === 0) return;
        if (blob.size > 8 * 1024 * 1024) {
          alert("Voice recording is too large (max 8 MB).");
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || "");
          const commaIdx = result.indexOf(",");
          if (commaIdx !== -1) {
            setAttachedAudio({
              mimeType: cleanMime,
              data: result.slice(commaIdx + 1),
              previewUrl: result,
              duration: recordingSeconds,
            });
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      alert("Microphone permission was denied or no microphone was found.");
    }
  };

  const stopRecording = (cancel = false) => {
    discardRecordingRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      stopStreamTracks();
      setIsRecording(false);
    }
  };

  const handleTranscribeAudio = async () => {
    if (!attachedAudio || transcribing || loading) return;
    setTranscribing(true);
    try {
      const text = await transcribeAudioWithGemini(
        attachedAudio,
        model,
        customApiKey || undefined
      );
      if (text?.trim()) {
        setInput((prev) => (prev ? `${prev} ${text.trim()}` : text.trim()));
        setAttachedAudio(null);
      }
    } catch (err) {
      alert(parseGeminiError(err).message);
    } finally {
      setTranscribing(false);
    }
  };

  const canSend = Boolean(input.trim() || attachedImage || attachedAudio);

  return (
    <main className="chat">
      {/* Navbar */}
      <header className="chat-navbar">
        <div className="navbar-left">
          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Open menu"
          >
            <img src={assets.menu_icon} alt="" className="sidebar-icon mono-icon" />
          </button>
          <span className="brand-title">Gemini</span>
          <button
            type="button"
            className="model-badge"
            onClick={() => setActiveModal("settings")}
            title="Change model or API key"
          >
            {activeModelLabel}
            {hasCustomKey ? " • Custom Key" : ""}
          </button>
        </div>

        <div className="navbar-right">
          <button
            type="button"
            className="icon-btn theme-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
          <button
            type="button"
            className="avatar-btn"
            onClick={() => setActiveModal("settings")}
            aria-label="Open settings"
            title="Settings"
          >
            <img
              src={assets.user_icon}
              alt="User profile"
              className="usericon"
            />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="chat-scroll-area" ref={resultBoxRef}>
        {showResult ? (
          <div className="result-box">
            <div className="chat-history">
              {history.map((message, index) => {
                const isLast = index === history.length - 1;
                return (
                  <div
                    key={message.id || index}
                    className={`message ${message.role}`}
                  >
                    {message.role === "user" ? (
                      <div className="user-message">
                        <img
                          src={assets.user_icon}
                          alt="You"
                          className="res-icon user-avatar"
                        />
                        <div className="user-bubble-wrap">
                          {message.image?.previewUrl && (
                            <img
                              src={message.image.previewUrl}
                              alt={message.image.name || "Uploaded attachment"}
                              className="attached-msg-img"
                            />
                          )}
                          {message.audio?.previewUrl && (
                            <audio
                              controls
                              src={message.audio.previewUrl}
                              className="attached-msg-audio"
                            />
                          )}
                          {message.content && (
                            <p className="usermsg" dir="auto">
                              {message.content}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : message.isLoading ? (
                      <div className="assistant-message">
                        <img
                          src={assets.gemini_icon}
                          alt="Gemini"
                          className="res-icon gemini-spin"
                        />
                        <div className="loader" aria-label="Generating response">
                          <hr />
                          <hr />
                          <hr />
                        </div>
                      </div>
                    ) : message.isError ? (
                      <div className="assistant-message">
                        <img
                          src={assets.gemini_icon}
                          alt="Gemini"
                          className="res-icon"
                        />
                        <div className="error-card">
                          <p dir="auto">{message.content}</p>
                          <div className="error-actions">
                            {(message.errorCode === "MISSING_KEY" ||
                              message.errorCode === "INVALID_KEY" ||
                              message.errorCode === "QUOTA_EXCEEDED" ||
                              message.errorCode === "MODEL_NOT_FOUND") && (
                              <button
                                type="button"
                                className="modal-btn-primary"
                                onClick={() => setActiveModal("settings")}
                              >
                                {message.errorCode === "QUOTA_EXCEEDED"
                                  ? "Add Your Own Key"
                                  : "Open Settings"}
                              </button>
                            )}
                            {isLast && (
                              <button
                                type="button"
                                className="modal-btn-secondary"
                                onClick={retryLastMessage}
                              >
                                Retry
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="assistant-message">
                        <img
                          src={assets.gemini_icon}
                          alt="Gemini"
                          className={`res-icon ${
                            loading && isLast ? "gemini-spin" : ""
                          }`}
                        />
                        <div className="assistant-body">
                          <MarkdownRenderer content={message.content} />
                          {message.content && !(loading && isLast) && (
                            <div className="msg-actions">
                              <CopyButton text={message.content} />
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="welcome-wrap">
            <div className="greet">
              <div className="greeting">
                <span>Hello, Sara.</span>
                <p>How can I help you today?</p>
              </div>
            </div>

            <div className="cards">
              {SUGGESTION_CARDS.map((card) => (
                <button
                  key={card.text}
                  type="button"
                  onClick={() => handleSuggestionClick(card.text)}
                  className="qcard"
                >
                  <p>{card.text}</p>
                  <img
                    src={card.icon}
                    alt=""
                    className="card-icon mono-icon"
                  />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Input Footer */}
      <footer className="chat-footer">
        <div className="inputq-container">
          {(attachedImage || attachedAudio || isRecording) && (
            <div className="attachments-bar">
              {attachedImage && (
                <div className="attachment-preview">
                  <img src={attachedImage.previewUrl} alt="Selected preview" />
                  <span className="attachment-name">{attachedImage.name}</span>
                  <button
                    type="button"
                    className="attachment-remove"
                    onClick={() => setAttachedImage(null)}
                    aria-label="Remove image"
                  >
                    ×
                  </button>
                </div>
              )}

              {attachedAudio && (
                <div className="attachment-preview audio-preview">
                  <audio controls src={attachedAudio.previewUrl} />
                  <button
                    type="button"
                    className="transcribe-btn"
                    onClick={handleTranscribeAudio}
                    disabled={transcribing || loading}
                    title="Convert voice to text using Gemini"
                  >
                    {transcribing ? "Transcribing..." : "Transcribe"}
                  </button>
                  <button
                    type="button"
                    className="attachment-remove"
                    onClick={() => setAttachedAudio(null)}
                    aria-label="Remove voice recording"
                  >
                    ×
                  </button>
                </div>
              )}

              {isRecording && (
                <div className="recording-pill">
                  <span className="rec-dot" />
                  <span>Recording {formatSeconds(recordingSeconds)}</span>
                  <button
                    type="button"
                    className="rec-action-btn rec-done"
                    onClick={() => stopRecording(false)}
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    className="rec-action-btn rec-cancel"
                    onClick={() => stopRecording(true)}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="inputq">
            <textarea
              ref={textareaRef}
              rows={1}
              placeholder={
                attachedAudio
                  ? "Send voice directly, or add a note..."
                  : "Enter a prompt here"
              }
              dir="auto"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              value={input}
            />
            <div className="icons-box">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleFileChange}
              />
              <button
                type="button"
                className="input-icon-btn"
                onClick={() => fileInputRef.current?.click()}
                title="Upload image"
                aria-label="Upload image"
              >
                <img
                  src={assets.gallery_icon}
                  alt=""
                  className="inputicon mono-icon"
                />
              </button>
              <button
                type="button"
                className={`input-icon-btn ${isRecording ? "listening" : ""}`}
                onClick={() => (isRecording ? stopRecording(false) : startRecording())}
                title={isRecording ? "Finish voice recording" : "Record voice message"}
                aria-label={isRecording ? "Finish voice recording" : "Record voice message"}
              >
                <img
                  src={assets.mic_icon}
                  alt=""
                  className="inputicon mono-icon"
                />
              </button>
              {loading ? (
                <button
                  type="button"
                  className="input-icon-btn stop-btn"
                  onClick={stopGeneration}
                  title="Stop generating"
                  aria-label="Stop generating"
                >
                  <span className="stop-square" />
                </button>
              ) : (
                <button
                  type="button"
                  className={`input-icon-btn send-btn ${canSend ? "active" : ""}`}
                  onClick={handleSend}
                  disabled={!canSend || transcribing}
                  title="Send prompt"
                  aria-label="Send prompt"
                >
                  <img
                    src={assets.send_icon}
                    alt=""
                    className="inputicon mono-icon"
                  />
                </button>
              )}
            </div>
          </div>
        </div>
        <p className="footer-note">
          Gemini may display inaccurate info, including about people, so
          double-check its responses.
        </p>
      </footer>
    </main>
  );
}

export default Chat;
