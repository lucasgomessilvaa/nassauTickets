import { useEffect, useRef, useState } from 'react';

function resolveWsUrl() {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function useWebSocket(onMessage) {
  const [status, setStatus] = useState('connecting');
  const handlerRef = useRef(onMessage);

  useEffect(() => {
    handlerRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    let ws = null;
    let reconnectTimer = null;
    let unmounted = false;

    function connect() {
      if (unmounted) return;
      setStatus((prev) => (prev === 'connected' ? 'connected' : 'connecting'));

      try {
        ws = new WebSocket(resolveWsUrl());
      } catch {
        setStatus('offline');
        reconnectTimer = setTimeout(connect, 3000);
        return;
      }

      ws.onopen = () => {
        if (!unmounted) setStatus('connected');
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (handlerRef.current) {
            handlerRef.current(parsed);
          }
        } catch {
          // Ignora frames inválidos
        }
      };

      ws.onerror = () => {
        if (!unmounted) setStatus('offline');
      };

      ws.onclose = () => {
        if (unmounted) return;
        setStatus('reconnecting');
        reconnectTimer = setTimeout(connect, 3000);
      };
    }

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  return status;
}
