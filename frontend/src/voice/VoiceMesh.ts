export interface VoicePeer {
  muted: boolean;
  /** Audio path to this player. One unreachable player never affects the others. */
  link?: 'connecting' | 'connected' | 'lost';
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
  restarts: number;
  recoveryTimer?: ReturnType<typeof setTimeout>;
}

const MAX_RESTARTS = 3;
const DISCONNECT_GRACE_MS = 5000;
const RESTART_WAIT_MS = 10_000;
/** Network drops and server restarts. Other codes mean the server refused or replaced this seat. */
const RETRYABLE_CLOSE = new Set([1001, 1006, 1011, 1012, 1013]);

/** One audio connection per other member. Only the lower stable player ID makes an offer. */
export class VoiceMesh {
  private readonly socket: WebSocket;
  private readonly links = new Map<string, Link>();
  private peers: Peers = {};
  private configuration: RTCConfiguration = {};
  private queue: Promise<void> = Promise.resolve();
  private id = '';
  private stopped = false;
  private heartbeat?: ReturnType<typeof setInterval>;
  private handshake?: ReturnType<typeof setTimeout>;

  constructor(
    url: string,
    token: string,
    private readonly microphone: MediaStream,
    private readonly onPeers: (peers: Peers) => void,
    private readonly onConnected: () => void,
    /** `retryable`: the connection dropped, as opposed to being refused or ended. */
    private readonly onEnded: (message: string, retryable: boolean) => void,
    private muted = true,
  ) {
    this.socket = new WebSocket(url);
    this.socket.onopen = () => this.send({ type: 'auth', token });
    this.handshake = setTimeout(() => this.fail('Voice could not connect. Try reconnecting.', true), 8000);
    this.socket.onmessage = (event) => {
      this.queue = this.queue.then(async () => {
        if (this.stopped || typeof event.data !== 'string') return;
        await this.receive(JSON.parse(event.data) as ServerMessage);
      }).catch(() => this.fail('Audio negotiation failed. Try reconnecting.'));
    };
    // A failed socket always closes too, and only the close event says why.
    this.socket.onclose = (event?: CloseEvent) => this.fail(
      'Voice disconnected. Reconnect to continue talking.', RETRYABLE_CLOSE.has(event?.code ?? 0),
    );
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
    const link: Link = { connection, queuedIce: [], restarts: 0 };
    this.links.set(id, link);
    this.update(id, { muted, link: 'connecting' });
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
      if (this.links.get(id) !== link) return;
      if (connection.connectionState === 'connected') {
        clearTimeout(link.recoveryTimer);
        link.restarts = 0;
        this.update(id, { link: 'connected' });
      } else if (connection.connectionState === 'failed') {
        this.recover(id, link);
      } else if (connection.connectionState === 'disconnected') {
        this.recoverAfter(id, link, DISCONNECT_GRACE_MS);
      }
    };
    if (this.id < id) await this.offer(id, link, false);
  }

  private async offer(id: string, link: Link, iceRestart: boolean) {
    const { connection } = link;
    const offer = await connection.createOffer({ iceRestart });
    await connection.setLocalDescription(offer);
    if (this.links.get(id) === link) this.send({ type: 'offer', to: id, sdp: offer.sdp });
  }

  private recoverAfter(id: string, link: Link, delay: number) {
    clearTimeout(link.recoveryTimer);
    link.recoveryTimer = setTimeout(() => {
      if (this.links.get(id) !== link) return;
      if (link.connection.connectionState === 'connected') this.update(id, { link: 'connected' });
      else this.recover(id, link);
    }, delay);
  }

  /** Re-establish one player's audio. As with the first offer, only the lower ID starts it. */
  private recover(id: string, link: Link) {
    clearTimeout(link.recoveryTimer);
    if (link.restarts >= MAX_RESTARTS) {
      this.update(id, { link: 'lost' });
      return;
    }
    link.restarts += 1;
    this.update(id, { link: 'connecting' });
    this.recoverAfter(id, link, RESTART_WAIT_MS);
    if (this.id < id) {
      this.queue = this.queue.then(async () => {
        if (!this.stopped && this.links.get(id) === link) await this.offer(id, link, true);
      }).catch(() => this.update(id, { link: 'lost' }));
    }
  }

  private update(id: string, change: Partial<VoicePeer>) {
    if (this.stopped || !this.links.has(id)) return;
    this.peers = { ...this.peers, [id]: { muted: true, ...this.peers[id], ...change } };
    this.onPeers(this.peers);
  }

  private dropPeer(id: string) {
    const link = this.links.get(id);
    this.links.delete(id);
    if (link) {
      clearTimeout(link.recoveryTimer);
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
        this.fail('Voice has ended for this match.');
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
      if (connection.remoteDescription) await this.addCandidate(connection, message.candidate);
      else if (link.queuedIce.length < 64) link.queuedIce.push(message.candidate);
      return;
    }
    // Only the designated initiator offers, so a repeated offer is its restart and cannot collide.
    if (message.type === 'offer' && (this.id < message.from || connection.signalingState !== 'stable')) return;
    if (message.type === 'answer' && connection.signalingState !== 'have-local-offer') return;
    await connection.setRemoteDescription({ type: message.type, sdp: message.sdp });
    for (const candidate of link.queuedIce.splice(0)) await this.addCandidate(connection, candidate);
    if (message.type === 'offer') {
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      if (this.links.get(message.from) === link) this.send({ type: 'answer', to: message.from, sdp: answer.sdp });
    }
  }

  private async addCandidate(connection: RTCPeerConnection, candidate: RTCIceCandidateInit) {
    try {
      await connection.addIceCandidate(candidate);
    } catch (error) {
      // Late trickle from the previous negotiation is normal after an ICE restart.
      if (!(error instanceof DOMException) || error.name !== 'OperationError') throw error;
    }
  }

  private fail(message: string, retryable = false) {
    if (this.stopped) return;
    this.close();
    this.onEnded(message, retryable);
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
