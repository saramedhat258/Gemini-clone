# Gemini Clone

[Demo Video](https://drive.google.com/file/d/1iQ9QfcINbKxPokI9mnxEJu1ZmnB7Io8B/view?usp=sharing)

A modern, responsive Google Gemini web clone built with React, Vite, and the official `@google/genai` SDK, featuring a secure serverless API proxy, multimodal input (text, images, and voice), and persistent chat history.

## ✨ Features

- **Streaming AI Responses**: Real-time streaming with Markdown rendering, syntax-styled code blocks, one-click copy, and a Stop Generation button.
- **Automatic Model Fallback**: Uses reliable Gemini Flash models (`gemini-flash-lite-latest`, `gemini-flash-latest`, `gemini-3.5-flash-lite`) with automatic fallback if a model experiences high demand (`503`) or rate limits.
- **Secure Serverless Proxy + Custom Key Fallback**: Requests run through a backend proxy (`/api/chat`) so the server API key is never exposed in the browser. Visitors can also enter their own free Gemini API key in **Settings** if the shared quota is reached.
- **Voice Recording & Transcription**: Record voice messages directly in the browser (`MediaRecorder`) and send audio to Gemini, or click **Transcribe** to convert speech (including Egyptian Arabic & mixed English) into text.
- **Image Understanding**: Attach images from your device and ask Gemini questions about them.
- **Persistent Conversations**: All chats are saved in `localStorage` with separate per-chat history, quick switching, and delete/clear controls.
- **Light & Dark Mode + Mobile Responsive**: Clean theme switching, RTL/LTR auto-detection (`dir="auto"`), and a slide-out sidebar drawer on mobile.

## 🛠️ Technologies Used

- **Frontend**: React 18, Vite, CSS3 (Custom Properties / Light & Dark Themes)
- **AI SDK**: `@google/genai`
- **Backend Proxy**: Vercel Serverless Functions (`api/chat.js`, `api/models.js`) + Vite dev-server middleware

## 🚀 Getting Started (Local Development)

1. **Clone the repository and install dependencies**:
   ```bash
   npm install
   ```

2. **Configure your environment variable**:
   Create a `.env` file in the project root (see `.env.example`):
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
   You can get a free API key from [Google AI Studio](https://aistudio.google.com/apikey).

3. **Run the development server**:
   ```bash
   npm run dev
   ```

## ☁️ Deploying on Vercel

1. Push your repository to GitHub.
2. Import the project on [Vercel](https://vercel.com).
3. In **Project Settings → Environment Variables**, add:
   - **Name**: `GEMINI_API_KEY`
   - **Value**: your Gemini API key
4. Click **Deploy**.
