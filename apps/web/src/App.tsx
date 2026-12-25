import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { BoardsPage } from './pages/BoardsPage.js';
import { WorkspacePage } from './pages/WorkspacePage.js';
import { useWorkspaceStore } from './store/workspaceStore.js';

function parseHashRoute(hash: string): { page: 'boards' } | { page: 'board'; id: string } {
  const match = hash.match(/^#\/board\/([^/]+)$/);
  if (match) {
    return { page: 'board', id: decodeURIComponent(match[1]) };
  }
  return { page: 'boards' };
}

export function App() {
  const [hash, setHash] = useState(() => window.location.hash || '#/');
  const [boardsRefreshTick, setBoardsRefreshTick] = useState(0);

  const refreshFromSse = useWorkspaceStore((s) => s.refreshFromSse);

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Global cross-process SSE subscription
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.addEventListener('db_changed', () => {
      void refreshFromSse();
      setBoardsRefreshTick((t) => t + 1);
    });
    return () => es.close();
  }, [refreshFromSse]);

  const navigate = (nextHash: string) => {
    window.location.hash = nextHash;
  };

  const route = parseHashRoute(hash);

  return (
    <>
      {route.page === 'boards' ? (
        <BoardsPage refreshTick={boardsRefreshTick} onNavigate={navigate} />
      ) : (
        <WorkspacePage boardId={route.id} onNavigate={navigate} />
      )}

      <Toaster position="bottom-right" expand={false} visibleToasts={4} richColors />
    </>
  );
}
