import { useContext, useEffect, useState } from "react";
import { Context } from "../context/Context";

function AppModal() {
  const {
    activeModal,
    setActiveModal,
    theme,
    toggleTheme,
    model,
    setModel,
    availableModels,
    customApiKey,
    setCustomApiKey,
    hasCustomKey,
    conversations,
    loadConversation,
    deleteConversation,
    clearAllConversations,
  } = useContext(Context);

  const [keyInput, setKeyInput] = useState(customApiKey || "");
  const [showKey, setShowKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setKeyInput(customApiKey || "");
    setSavedNotice(false);
  }, [activeModal, customApiKey]);

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setActiveModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModal, setActiveModal]);

  if (!activeModal) return null;

  const handleSaveKey = (e) => {
    e.preventDefault();
    setCustomApiKey(keyInput);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleClearKey = () => {
    setKeyInput("");
    setCustomApiKey("");
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div
      className="app-modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) setActiveModal(null);
      }}
    >
      <div className="app-modal">
        <div className="app-modal-header">
          <h2>
            {activeModal === "settings" && "Settings"}
            {activeModal === "help" && "Help & API Key Guide"}
            {activeModal === "activity" && "Chat Activity"}
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={() => setActiveModal(null)}
            aria-label="Close modal"
          >
            ×
          </button>
        </div>

        <div className="app-modal-body">
          {activeModal === "settings" && (
            <>
              <form className="modal-section" onSubmit={handleSaveKey}>
                <label htmlFor="gemini-api-key-input" className="modal-label">
                  Custom Gemini API Key (Optional)
                </label>
                <p className="modal-hint">
                  {hasCustomKey
                    ? "Currently using your own saved API key from this browser."
                    : "Currently using the site's shared server key. If its limit runs out, you can paste your own free key here."}
                  {" "}Stored only in your browser&apos;s <code>localStorage</code>. Get a key from{" "}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="md-link"
                  >
                    Google AI Studio
                  </a>
                  .
                </p>
                <div className="api-key-row">
                  <input
                    id="gemini-api-key-input"
                    type={showKey ? "text" : "password"}
                    className="modal-input"
                    placeholder="AIza... (leave empty to use server key)"
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="modal-btn-secondary"
                    onClick={() => setShowKey((prev) => !prev)}
                  >
                    {showKey ? "Hide" : "Show"}
                  </button>
                </div>
                <div className="modal-actions-row">
                  <button type="submit" className="modal-btn-primary">
                    Save Key
                  </button>
                  {customApiKey && (
                    <button
                      type="button"
                      className="modal-btn-secondary"
                      onClick={handleClearKey}
                    >
                      Use Server Key
                    </button>
                  )}
                  {savedNotice && <span className="saved-badge">Saved!</span>}
                </div>
              </form>

              <div className="modal-section">
                <span className="modal-label">Model (Auto-fallback enabled)</span>
                <p className="modal-hint">
                  If one model has high demand, the app automatically falls back to the next reliable model.
                </p>
                <div className="model-grid">
                  {availableModels.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`model-option ${model === m.id ? "active" : ""}`}
                      onClick={() => setModel(m.id)}
                    >
                      <strong>{m.label}</strong>
                      <span>{m.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="modal-section modal-row-between">
                <div>
                  <span className="modal-label">Appearance</span>
                  <p className="modal-hint mb-0">
                    Current theme: {theme === "dark" ? "Dark" : "Light"}
                  </p>
                </div>
                <button
                  type="button"
                  className="modal-btn-secondary"
                  onClick={toggleTheme}
                >
                  Switch to {theme === "dark" ? "Light" : "Dark"}
                </button>
              </div>

              <div className="modal-section modal-row-between danger-zone">
                <div>
                  <span className="modal-label">Chat History</span>
                  <p className="modal-hint mb-0">
                    {conversations.length} saved{" "}
                    {conversations.length === 1 ? "conversation" : "conversations"}
                  </p>
                </div>
                <button
                  type="button"
                  className="modal-btn-danger"
                  disabled={conversations.length === 0}
                  onClick={() => {
                    if (window.confirm("Delete all saved conversations?")) {
                      clearAllConversations();
                    }
                  }}
                >
                  Clear All
                </button>
              </div>
            </>
          )}

          {activeModal === "help" && (
            <div className="help-content">
              <div className="modal-section">
                <span className="modal-label">Using your own Gemini API key</span>
                <ol className="help-steps">
                  <li>
                    Open{" "}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="md-link"
                    >
                      Google AI Studio
                    </a>{" "}
                    and sign in with your Google account.
                  </li>
                  <li>
                    Click <strong>Create API key</strong> and copy it.
                  </li>
                  <li>
                    Open <strong>Settings → Custom Gemini API Key</strong>, paste it, and
                    click <strong>Save Key</strong>.
                  </li>
                </ol>
              </div>
              <div className="modal-section">
                <span className="modal-label">Shortcuts & Features</span>
                <ul className="help-list">
                  <li>
                    <strong>Enter</strong> to send, <strong>Shift + Enter</strong> for a
                    new line.
                  </li>
                  <li>
                    Click the gallery icon to attach an image and ask Gemini about it.
                  </li>
                  <li>
                    Click the microphone icon to record a voice message (understands
                    Egyptian Arabic & English naturally) or click{" "}
                    <strong>Transcribe</strong> to turn it into text.
                  </li>
                  <li>
                    Click <strong>Check Available Models</strong> in Settings if a model
                    returns an unavailable error.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {activeModal === "activity" && (
            <div className="activity-content">
              {conversations.length === 0 ? (
                <p className="modal-hint">
                  No conversations yet. Start a new chat to see your activity here.
                </p>
              ) : (
                <div className="activity-list">
                  {conversations.map((conv) => (
                    <div key={conv.id} className="activity-item">
                      <button
                        type="button"
                        className="activity-open-btn"
                        onClick={() => {
                          loadConversation(conv.id);
                          setActiveModal(null);
                        }}
                      >
                        <strong dir="auto">{conv.name}</strong>
                        <span>
                          {(conv.history || []).length} messages
                          {conv.updatedAt
                            ? ` • ${new Date(conv.updatedAt).toLocaleDateString()}`
                            : ""}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="activity-del-btn"
                        onClick={() => deleteConversation(conv.id)}
                        aria-label={`Delete ${conv.name}`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default AppModal;
