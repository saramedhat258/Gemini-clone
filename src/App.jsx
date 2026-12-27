import "./App.css";
import AppModal from "./components/AppModal";
import Chat from "./components/Chat";
import Sidebar from "./components/Sidebar";

function App() {
  return (
    <div className="app-shell">
      <Sidebar />
      <Chat />
      <AppModal />
    </div>
  );
}

export default App;
