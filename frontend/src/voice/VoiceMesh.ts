export interface VoicePeer {
  muted: boolean;
  stream?: MediaStream;
}

type Peers = Record<string, VoicePeer>;

type ServerMessage =
  | { type: 'welcome'; player_id: string; peers: { player_id: string; muted: boolean }[];
      ice_servers: RTCIceServer[]; relay_only: boolean }
  | { type: 'joined' | 'mute'; player_id: string; muted: boolean }
  | { type: 'left' | 'unavailable'; player_id: string }
  | { type: 'offer' | 'answer'; from: string; sdp: string }
  | { type: 'ice'; from: string; candidate: RTCIceCandidateInit }
  | { type: 'pong' | 'ended' | 'relay_unavailable' };

interface Link {
  connection: RTCPeerConnection;
  queuedIce: RTCIceCandidateInit[];
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

/** One audio connection per other member. Only the lower stable player ID makes an offer. */
export class VoiceMesh {
  private readonly socket: WebSocket;
  private readonly links = new Map<string, Link>();
  private peers: Peers = {};
  private configuration: RTCConfiguration = {};
  private queue: Promise<void> = Promise.resolve();
  private id = '';
  private stopped = false;
  private muted = true;
  private heartbeat?: ReturnType<typeof setInterval>;
  private handshake?: ReturnType<typeof setTimeout>;

  constructor(
    url: string,
    token: string,
    private readonly microphone: MediaStream,
    private readonly onPeers: (peers: Peers) => void,
    private readonly onConnected: () => void,
    private readonly onEnded: (message: string) => void,
  ) {
    this.socket = new WebSocket(url);
    this.socket.onopen = () => this.send({ type: 'auth', token });
    this.handshake = setTimeout(() => this.fail('Voice could not connect. Try reconnecting.'), 8000);
    this.socket.onmessage = (event) => {
      this.queue = this.queue.then(async () => {
        if (this.stopped || typeof event.data !== 'string') return;
        await this.receive(JSON.parse(event.data) as ServerMessage);
      }).catch(() => this.fail('Audio negotiation failed. Try reconnecting.'));
    };
    this.socket.onclose = () => this.fail('Voice disconnected. Reconnect to continue talking.');
    this.socket.onerror = () => this.fail('Voice is unavailable. Check your connection and try again.');
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.microphone.getAudioTracks().forEach((track) => { track.enabled = !muted && !this.stopped; });
    this.send({ type: 'mute', muted });
  }

  private send(message: object) {
    if (!this.stopped && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  private async addPeer(id: string, muted: boolean) {
    if (this.stopped || id === this.id || this.links.has(id)) return;
    const connection = new RTCPeerConnection(this.configuration);
    const link: Link = { connection, queuedIce: [] };
    this.links.set(id, link);
    this.update(id, { muted });
    this.microphone.getAudioTracks().forEach((track) => connection.addTrack(track, this.microphone));
    connection.onicecandidate = ({ candidate }) => {
      if (candidate && this.links.get(id) === link) {
        this.send({ type: 'ice', to: id, candidate: candidate.toJSON() });
      }
    };
    connection.ontrack = (event) => {
      if (event.track.kind !== 'audio' || this.links.get(id) !== link) return;
      this.update(id, { stream: event.streams[0] ?? new MediaStream([event.track]) });
    };
    connection.onconnectionstatechange = () => {
      clearTimeout(link.disconnectTimer);
      if (this.links.get(id) !== link) return;
      if (connection.connectionState === 'failed') {
        this.fail('A peer connection failed. Reconnect, or have the host check TURN configuration.');
      } else if (connection.connectionState === 'disconnected') {
        link.disconnectTimer = setTimeout(() => {
          if (this.links.get(id) === link && connection.connectionState === 'disconnected') {
            this.fail('The audio connection dropped. Try reconnecting.');
          }
        }, 5000);
      }
    };
    if (this.id < id) {
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      if (this.links.get(id) === link) this.send({ type: 'offer', to: id, sdp: offer.sdp });
    }
  }

  private update(id: string, change: Partial<VoicePeer>) {
    this.peers = { ...this.peers, [id]: { muted: true, ...this.peers[id], ...change } };
    this.onPeers(this.peers);
  }

  private dropPeer(id: string) {
    const link = this.links.get(id);
    this.links.delete(id);
    if (link) {
      clearTimeout(link.disconnectTimer);
      link.connection.onconnectionstatechange = null;
      link.connection.ontrack = null;
      link.connection.onicecandidate = null;
      link.connection.close();
    }
    if (this.peers[id]) {
      this.peers[id].stream?.getTracks().forEach((track) => track.stop());
      const peers = { ...this.peers };
      delete peers[id];
      this.peers = peers;
      this.onPeers(peers);
    }
  }

  private async receive(message: ServerMessage) {
    switch (message.type) {
      case 'welcome':
        if (this.id) return;
        clearTimeout(this.handshake);
        this.id = message.player_id;
        this.configuration = {
          iceServers: message.ice_servers,
          iceTransportPolicy: message.relay_only ? 'relay' : 'all',
        };
        this.heartbeat = setInterval(() => this.send({ type: 'ping' }), 8000);
        this.send({ type: 'mute', muted: this.muted });
        this.onConnected();
        for (const peer of message.peers) await this.addPeer(peer.player_id, peer.muted);
        return;
      case 'joined':
        if (this.id) await this.addPeer(message.player_id, message.muted);
        return;
      case 'left':
      case 'unavailable':
        this.dropPeer(message.player_id);
        return;
      case 'mute':
        if (this.links.has(message.player_id)) this.update(message.player_id, { muted: message.muted });
        return;
      case 'ended':
        this.fail('Voice has ended for this discussion.');
        return;
      case 'relay_unavailable':
        this.fail('The voice relay is unavailable. Reconnect to try again.');
        return;
      case 'pong':
        return;
    }
    const link = this.links.get(message.from);
    if (!link) return;
    const connection = link.connection;
    if (message.type === 'ice') {
      if (connection.remoteDescription) await connection.addIceCandidate(message.candidate);
      else if (link.queuedIce.length < 64) link.queuedIce.push(message.candidate);
      return;
    }
    // An unexpected or repeated offer cannot collide with the designated initiator.
    if (message.type === 'offer' && (this.id < message.from || connection.remoteDescription)) return;
    if (message.type === 'answer' && connection.signalingState !== 'have-local-offer') return;
    await connection.setRemoteDescription({ type: message.type, sdp: message.sdp });
    for (const candidate of link.queuedIce.splice(0)) await connection.addIceCandidate(candidate);
    if (message.type === 'offer') {
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      if (this.links.get(message.from) === link) this.send({ type: 'answer', to: message.from, sdp: answer.sdp });
    }
  }

  private fail(message: string) {
    if (this.stopped) return;
    this.close();
    this.onEnded(message);
  }

  close() {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.heartbeat);
    clearTimeout(this.handshake);
    this.socket.onopen = this.socket.onmessage = this.socket.onerror = this.socket.onclose = null;
    this.socket.close();
    for (const id of this.links.keys()) this.dropPeer(id);
  }
}
