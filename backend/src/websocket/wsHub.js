const { WebSocketServer } = require('ws');

class WebSocketHub {
  constructor() {
    this.wss = null;
  }

  attach(server) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('error', (err) => {
      console.error('[wsHub] Erro no servidor WebSocket:', err.message);
    });
    this.wss.on('connection', (socket) => {
      socket.isAlive = true;
      socket.on('error', () => {
        // Ignora falhas de socket em desconexões abruptas
      });
      socket.on('pong', () => {
        socket.isAlive = true;
      });
      if (socket.readyState === 1) {
        socket.send(
          JSON.stringify({
            event: 'connected',
            payload: { timestamp: new Date().toISOString() },
          })
        );
      }
    });

    const interval = setInterval(() => {
      if (!this.wss) return;
      for (const client of this.wss.clients) {
        if (!client.isAlive) {
          client.terminate();
          continue;
        }
        client.isAlive = false;
        client.ping();
      }
    }, 30000);

    this.wss.on('close', () => clearInterval(interval));
  }

  broadcast(event, payload) {
    if (!this.wss) return;
    const message = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
    for (const client of this.wss.clients) {
      if (client.readyState === 1) {
        client.send(message);
      }
    }
  }
}

module.exports = { WebSocketHub };
