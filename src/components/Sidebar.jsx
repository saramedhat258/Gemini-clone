import { useContext, useState } from "react";
import { assets } from "../assets/assets";
import { Context } from "../context/Context";

function Sidebar() {
  const [extended, setExtended] = useState(false);
  const {
    newchat,
    loadConversation,
    deleteConversation,
    conversations,
    currentConvID,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    setActiveModal,
  } = useContext(Context);

  const isOpen = extended || mobileSidebarOpen;

  return (
    <>
      {mobileSidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`sidebar ${extended ? "extended-menu" : "not-extended"} ${
          mobileSidebarOpen ? "mobile-open" : ""
        }`}
        aria-label="Conversation sidebar"
      >
        <div className="top-sidebar">
          <div className="sidebar-top-row">
            <button
              type="button"
              className="icon-btn menu-toggle-btn"
              onClick={() => {
                if (mobileSidebarOpen) {
                  setMobileSidebarOpen(false);
                } else {
                  setExtended((prev) => !prev);
                }
              }}
              aria-label={isOpen ? "Collapse sidebar" : "Expand sidebar"}
              title={isOpen ? "Collapse menu" : "Expand menu"}
            >
              <img src={assets.menu_icon} className="sidebar-icon mono-icon" alt="" />
            </button>
          </div>

          <button
            type="button"
            onClick={newchat}
            className={`newchat ${isOpen ? "extended" : ""}`}
            title="Start a new chat"
          >
            <img src={assets.plus_icon} className="sidebar-icon mono-icon" alt="" />
            {isOpen && <span>New Chat</span>}
          </button>

          {isOpen && (
            <div className="recent-box">
              <p className="recent-title">Recent</p>
              {conversations.length === 0 ? (
                <p className="recent-empty">No recent chats yet</p>
              ) : (
                <div className="recent-list">
                  {conversations.map((conv) => (
                    <div
                      key={conv.id}
                      className={`recent-msg-row ${
                        currentConvID === conv.id ? "active" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => loadConversation(conv.id)}
                        className="recent-msg"
                        title={conv.name}
                      >
                        <img
                          src={assets.message_icon}
                          className="sidebar-icon mono-icon"
                          alt=""
                        />
                        <span dir="auto">{conv.name}</span>
                      </button>
                      <button
                        type="button"
                        className="recent-delete-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteConversation(conv.id);
                        }}
                        aria-label={`Delete conversation ${conv.name}`}
                        title="Delete chat"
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

        <div className="bottom-sidebar">
          <button
            type="button"
            className={`bottom-box ${isOpen ? "extended" : ""}`}
            onClick={() => {
              setActiveModal("help");
              setMobileSidebarOpen(false);
            }}
            title="Help & API Key Guide"
          >
            <img src={assets.question_icon} alt="" className="sidebar-icon mono-icon" />
            {isOpen && <span>Help</span>}
          </button>
          <button
            type="button"
            className={`bottom-box ${isOpen ? "extended" : ""}`}
            onClick={() => {
              setActiveModal("activity");
              setMobileSidebarOpen(false);
            }}
            title="Chat Activity"
          >
            <img src={assets.history_icon} alt="" className="sidebar-icon mono-icon" />
            {isOpen && <span>Activity</span>}
          </button>
          <button
            type="button"
            className={`bottom-box ${isOpen ? "extended" : ""}`}
            onClick={() => {
              setActiveModal("settings");
              setMobileSidebarOpen(false);
            }}
            title="Settings"
          >
            <img src={assets.setting_icon} alt="" className="sidebar-icon mono-icon" />
            {isOpen && <span>Settings</span>}
          </button>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
