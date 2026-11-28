import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import "@/client/styles/app.css";
import { useThemePreference } from "@/client/lib/theme";
import { ProjectsPage } from "@/client/pages/ProjectsPage";
import { ProjectPage } from "@/client/pages/ProjectPage";

// Hash routing: the site is static (GitHub Pages), so paths live after '#'
// and every URL loads the same index.html.

function readHash(): string {
  const hash = window.location.hash.replace(/^#/, "");
  return hash.startsWith("/") ? hash : "/";
}

function App() {
  const { themePreference } = useThemePreference();
  const [path, setPath] = useState(readHash);

  useEffect(() => {
    const onChange = () => setPath(readHash());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const navigate = useCallback((next: string) => {
    window.location.hash = next;
    setPath(next);
  }, []);

  const projectMatch = /^\/projects\/([^/]+)$/.exec(path);

  return (
    <>
      {projectMatch ? (
        <ProjectPage id={projectMatch[1]!} navigate={navigate} />
      ) : (
        <ProjectsPage navigate={navigate} />
      )}
      <Toaster theme={themePreference} position="bottom-right" />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
