import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import server from "../utils/environment";
import { client } from "../utils/api";
import { randomHex } from "../utils/roomCode";

const FALLBACK_ICE = [{ urls: "stun:stun.l.google.com:19302" }];

function getClientKey() {
    let key = sessionStorage.getItem("meetnest-client");
    if (!key) {
        key = randomHex(12);
        sessionStorage.setItem("meetnest-client", key);
    }
    return key;
}

/**
 * Mesh signalling: the newest participant sends the offers. Every connection has one
 * audio and one video transceiver from the start, so camera, microphone and screen
 * changes are track swaps that never need renegotiation.
 */
export default function useMeetingRoom({ code, token, audioTrack, videoTrack, audioOn, videoOn, sharing }) {
    const [status, setStatus] = useState("idle"); // idle | connecting | connected | reconnecting | rejected
    const [error, setError] = useState("");
    const [participants, setParticipants] = useState([]);
    const [messages, setMessages] = useState([]);
    const [unread, setUnread] = useState(0);
    const clientKey = useRef(getClientKey()).current;

    const socketRef = useRef(null);
    const peers = useRef(new Map());
    const iceServers = useRef(FALLBACK_ICE);
    const tracks = useRef({});
    const media = useRef({});
    const chatOpen = useRef(false);
    const joined = useRef(false);
    const attempt = useRef(0);

    tracks.current = { audio: audioTrack, video: videoTrack };
    media.current = { audio: audioOn, video: videoOn, screen: sharing };

    const patch = useCallback((id, changes) => {
        setParticipants(list => list.map(p => (p.id === id ? { ...p, ...changes } : p)));
    }, []);

    const closePeer = useCallback((id) => {
        const peer = peers.current.get(id);
        if (!peer) return;
        clearTimeout(peer.timer);
        peer.pc.close();
        peers.current.delete(id);
    }, []);

    const closeAllPeers = useCallback(() => {
        [...peers.current.keys()].forEach(closePeer);
    }, [closePeer]);

    const sendOffer = useCallback(async (id, peer, options) => {
        await peer.pc.setLocalDescription(await peer.pc.createOffer(options));
        socketRef.current?.emit("signal", id, { description: peer.pc.localDescription });
    }, []);

    const createPeer = useCallback((id, initiator) => {
        const pc = new RTCPeerConnection({ iceServers: iceServers.current });
        const peer = { pc, stream: new MediaStream(), pending: [], chain: Promise.resolve(), timer: null };
        peers.current.set(id, peer);

        const restart = () => {
            if (initiator && pc.signalingState === "stable") {
                sendOffer(id, peer, { iceRestart: true }).catch(e => console.warn("ICE restart failed:", e));
            }
        };

        pc.onicecandidate = ({ candidate }) => {
            if (candidate) socketRef.current?.emit("signal", id, { candidate });
        };
        pc.ontrack = ({ track }) => {
            peer.stream.addTrack(track);
            patch(id, { stream: peer.stream });
        };
        pc.onconnectionstatechange = () => {
            const state = pc.connectionState;
            patch(id, { connection: state });
            clearTimeout(peer.timer);
            if (state === "failed") restart();
            if (state === "disconnected") peer.timer = setTimeout(restart, 4000);
        };

        if (initiator) {
            ["audio", "video"].forEach(kind => {
                const { sender } = pc.addTransceiver(kind, { direction: "sendrecv" });
                sender.replaceTrack(tracks.current[kind] || null);
            });
        }
        return peer;
    }, [patch, sendOffer]);

    const handleSignal = useCallback((from, signal) => {
        const peer = peers.current.get(from) || createPeer(from, false);
        const { pc } = peer;
        // Handle one signal at a time so offers, answers and candidates stay ordered.
        peer.chain = peer.chain.then(async () => {
            if (pc.signalingState === "closed") return;
            if (signal.description) {
                await pc.setRemoteDescription(signal.description);
                if (signal.description.type === "offer") {
                    for (const transceiver of pc.getTransceivers()) {
                        transceiver.direction = "sendrecv";
                        await transceiver.sender.replaceTrack(tracks.current[transceiver.receiver.track.kind] || null);
                    }
                    await pc.setLocalDescription(await pc.createAnswer());
                    socketRef.current?.emit("signal", from, { description: pc.localDescription });
                }
                for (const candidate of peer.pending.splice(0)) await pc.addIceCandidate(candidate);
            } else if (signal.candidate) {
                if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
                else peer.pending.push(signal.candidate);
            }
        }).catch(e => console.warn("Signalling error:", e));
    }, [createPeer]);

    const leave = useCallback(() => {
        attempt.current += 1;
        joined.current = false;
        const socket = socketRef.current;
        socketRef.current = null;
        if (socket) {
            socket.removeAllListeners();
            if (socket.connected) socket.emit("leave-call");
            socket.disconnect();
        }
        closeAllPeers();
    }, [closeAllPeers]);

    const join = useCallback(async (username) => {
        leave();
        const run = attempt.current;
        setStatus("connecting");
        setError("");
        setParticipants([]);
        setMessages([]);

        try {
            iceServers.current = (await client.get("/ice", { timeout: 5000 })).data.iceServers || FALLBACK_ICE;
        } catch {
            iceServers.current = FALLBACK_ICE;
        }
        if (run !== attempt.current) return;

        const socket = io(server || undefined);
        socketRef.current = socket;

        const lost = () => {
            joined.current = false;
            closeAllPeers();
            setParticipants([]);
            setStatus("reconnecting");
        };

        socket.on("connect", async () => {
            const sent = JSON.stringify(media.current);
            let reply;
            try {
                reply = await socket.timeout(10000).emitWithAck("join-call", {
                    room: code, username, token, clientKey, media: media.current
                });
            } catch {
                if (socket === socketRef.current) socket.disconnect().connect();
                return;
            }
            if (socket !== socketRef.current) return;
            if (!reply.ok) {
                setError(reply.error);
                setStatus("rejected");
                leave();
                return;
            }
            joined.current = true;
            setError("");
            setStatus("connected");
            setMessages(reply.messages);
            setParticipants(reply.participants);
            reply.participants.forEach(({ id }) => {
                const peer = createPeer(id, true);
                sendOffer(id, peer).catch(e => console.warn("Offer failed:", e));
            });
            if (JSON.stringify(media.current) !== sent) socket.emit("media-update", media.current);
        });

        socket.on("disconnect", (reason) => {
            lost();
            if (reason === "io server disconnect") socket.connect();
        });
        socket.on("connect_error", () => {
            setStatus("reconnecting");
            setError("Can’t reach the meeting server. Retrying…");
        });
        socket.on("signal", handleSignal);
        socket.on("user-joined", (participant) => {
            setParticipants(list => [...list.filter(p => p.id !== participant.id), participant]);
        });
        socket.on("user-left", (id) => {
            closePeer(id);
            setParticipants(list => list.filter(p => p.id !== id));
        });
        socket.on("media-update", patch);
        socket.on("chat-message", (message) => {
            setMessages(list => (list.some(m => m.id === message.id) ? list : [...list, message]));
            if (message.senderKey !== clientKey && !chatOpen.current) setUnread(n => n + 1);
        });
    }, [code, token, clientKey, leave, closeAllPeers, closePeer, createPeer, sendOffer, handleSignal, patch]);

    useEffect(() => {
        peers.current.forEach(({ pc }) => {
            if (pc.signalingState === "closed") return;
            pc.getTransceivers().forEach(({ sender, receiver }) => {
                const next = (receiver.track.kind === "audio" ? audioTrack : videoTrack) || null;
                if (sender.track !== next) sender.replaceTrack(next).catch(e => console.warn("Track swap failed:", e));
            });
        });
    }, [audioTrack, videoTrack]);

    useEffect(() => {
        if (joined.current) socketRef.current?.emit("media-update", { audio: audioOn, video: videoOn, screen: sharing });
    }, [audioOn, videoOn, sharing]);

    useEffect(() => leave, [leave]);

    const sendMessage = useCallback(async (text) => {
        const socket = socketRef.current;
        if (!socket?.connected || !joined.current) throw new Error("You’re offline. Your message wasn’t sent.");
        let reply;
        try {
            reply = await socket.timeout(8000).emitWithAck("chat-message", { text });
        } catch {
            throw new Error("The message may not have been delivered. Check your connection.");
        }
        if (!reply.ok) throw new Error(reply.error);
    }, []);

    const setChatOpen = useCallback((open) => {
        chatOpen.current = open;
        if (open) setUnread(0);
    }, []);

    return { status, error, participants, messages, unread, clientKey, join, leave, sendMessage, setChatOpen };
}
