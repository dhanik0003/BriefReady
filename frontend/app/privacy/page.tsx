export default function Privacy() {
  return <article className="narrow prose">
    <h1>Privacy</h1>
    <h2>Saved projects</h2><p>Creating a project explicitly saves your client request under your account. BriefReady retains original messages, derived analyses, clarification answers, briefs, and activity until you delete the project or account. Google sign-in supplies account details for authentication.</p>
    <h2>AI processing</h2><p>If an AI provider is configured, analyzing a saved project sends the original request and its category to the configured service (Google Gemini, OpenAI or OpenRouter). The provider’s own processing and retention policies apply.</p>
    <h2>Sharing and deletion</h2><p>Anyone with an active share link can read the selected brief. Review its text before generating a link. Revoke links from your project, delete individual projects from the workspace, or delete your account and projects from your profile.</p>
  </article>;
}
