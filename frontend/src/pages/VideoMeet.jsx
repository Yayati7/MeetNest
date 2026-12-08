import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, TextField, Tooltip } from "@mui/material";
import VideocamIcon from "@mui/icons-material/Videocam";
import VideocamOffIcon from "@mui/icons-material/VideocamOff";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import CallEndIcon from "@mui/icons-material/CallEnd";
import ScreenShareIcon from "@mui/icons-material/ScreenShare";
import StopScreenShareIcon from "@mui/icons-material/StopScreenShare";
import ChatIcon from "@mui/icons-material/Chat";
import PeopleIcon from "@mui/icons-material/People";
import LinkIcon from "@mui/icons-material/Link";
import styles from "../styles/videoComponent.module.css";
import { AuthContext } from "../contexts/AuthContext";
import { normalizeRoomCode } from "../utils/roomCode";
import useLocalMedia from "../meeting/useLocalMedia";
import useMeetingRoom from "../meeting/useMeetingRoom";
import useTileGrid from "../meeting/useTileGrid";
import VideoTile from "../meeting/VideoTile";
import { ChatPanel, PeoplePanel } from "../meeting/SidePanel";

function Control({ label, onClick, off, active, danger, disabled, children }) {
    return (
        <Tooltip title={label}>
            <span>
                <button type="button" aria-label={label} onClick={onClick} disabled={disabled}
                    className={`${styles.control} ${off ? styles.controlOff : ""} ${active ? styles.controlActive : ""} ${danger ? styles.controlLeave : ""}`}>
                    {children}
                </button>
            </span>
        </Tooltip>
    );
}

function useStream(track) {
    return useMemo(() => (track ? new MediaStream([track]) : null), [track]);
}

function Lobby({ media, preview, name, setName, onJoin, onBack, joinError }) {
    const video = useRef(null);
    useEffect(() => {
        if (video.current) video.current.srcObject = preview;
    }, [preview]);

    const ready = media.videoOn;
    const state = media.requesting ? "Connecting your camera…" : media.videoTrack ? "Camera off" : "Camera unavailable";

    return (
        <div className="lobbyRoot">
            <div className="lobbyTopbar">
                <button type="button" className="lobbyBack" onClick={onBack}>← <span>Back</span></button>
                <div className="lobbyBrand"><img src="/meetnest-icon.png" alt="" /><span>MeetNest</span></div>
                <span className="lobbyPrivate"><i /> Anyone with the code can join</span>
            </div>
            <main className="lobbyMain">
                <div className="lobbyIntro">
                    <span className="eyebrow">ONE MOMENT BEFORE YOU JOIN</span>
                    <h1 className="lobbyTitle">Look good. <br /><em>Feel ready.</em></h1>
                    <p>Check your camera and microphone, add a name, then step into the conversation.</p>
                </div>
                <section className="lobbyCard" aria-label="Meeting setup">
                    <div className="previewBox">
                        <video ref={video} autoPlay muted playsInline style={{ visibility: ready ? "visible" : "hidden" }} />
                        {!ready && <div className="previewState"><span className={media.requesting ? "previewSpinner" : "previewCameraIcon"}>{media.requesting ? "" : "◉"}</span><strong>{state}</strong><span>{media.requesting ? "Your browser may ask for permission." : "You can still join and turn it on later."}</span></div>}
                        <div className="previewControls">
                            <Control label={media.audioOn ? "Mute microphone" : "Unmute microphone"} off={!media.audioOn} disabled={media.requesting} onClick={() => media.toggle("audio")}>{media.audioOn ? <MicIcon /> : <MicOffIcon />}</Control>
                            <Control label={media.videoOn ? "Turn camera off" : "Turn camera on"} off={!media.videoOn} disabled={media.requesting} onClick={() => media.toggle("video")}>{media.videoOn ? <VideocamIcon /> : <VideocamOffIcon />}</Control>
                        </div>
                    </div>
                    <form className="lobbySetup" onSubmit={event => { event.preventDefault(); if (name.trim()) onJoin(); }}>
                        <div className="setupHeading"><span className="setupStep">01</span><div><h2>Make yourself at home</h2><p>Choose how you’ll appear in the room.</p></div></div>
                        <label className="lobbyNameLabel" htmlFor="meeting-name">Your name</label>
                        <TextField id="meeting-name" className="lobbyNameInput" fullWidth variant="outlined" value={name} onChange={(event) => setName(event.target.value)} inputProps={{ maxLength: 32 }} />
                        <div className="deviceChecks">
                            <span className={media.videoOn ? "deviceReady" : "deviceWaiting"}><i />{media.videoOn ? "Camera on" : "Camera off"}</span>
                            <span className={media.audioOn ? "deviceReady" : "deviceWaiting"}><i />{media.audioOn ? "Microphone on" : "Microphone off"}</span>
                        </div>
                        {media.error && <p className="authNotice error lobbyError" role="alert">{media.error} <button type="button" onClick={media.retry}>Try again</button></p>}
                        {joinError && <p className="authNotice error lobbyError" role="alert">{joinError}</p>}
                        <Button className="connectBtn" variant="contained" type="submit" disabled={!name.trim() || media.requesting}>{media.requesting ? "PREPARING…" : "JOIN THE MEETING"}<span aria-hidden="true">→</span></Button>
                        <p className="lobbyPrivacy">You can change your camera and microphone any time in the meeting.</p>
                    </form>
                </section>
            </main>
        </div>
    );
}

function MeetingRoom({ code }) {
    const navigate = useNavigate();
    const { token, user } = useContext(AuthContext);
    const media = useLocalMedia();
    const room = useMeetingRoom({ code, token, audioTrack: media.audioTrack, videoTrack: media.videoTrack, audioOn: media.audioOn, videoOn: media.videoOn, sharing: media.sharing });
    const preview = useStream(media.videoTrack);

    const [typedName, setTypedName] = useState(null);
    const [guestName] = useState(() => `Guest ${Math.floor(100 + Math.random() * 900)}`);
    const name = typedName ?? (user?.name?.slice(0, 32) || guestName);
    const [inMeeting, setInMeeting] = useState(false);
    const [panel, setPanel] = useState(null);
    const [draft, setDraft] = useState("");
    const [copied, setCopied] = useState("");
    const stage = useRef(null);

    const self = { id: "self", isSelf: true, username: name.trim(), stream: preview, audio: media.audioOn, video: media.videoOn, screen: media.sharing, connection: "connected" };
    const people = [self, ...room.participants];
    const presenter = people.find(p => p.screen && !p.isSelf) || (media.sharing ? self : null);
    const grid = useTileGrid(stage, presenter ? 1 : people.length, `${inMeeting}-${Boolean(presenter)}`);
    const live = inMeeting && room.status !== "rejected";

    const { setChatOpen } = room;
    useEffect(() => { setChatOpen(panel === "chat"); }, [panel, setChatOpen]);

    const exit = () => navigate(token ? "/home" : "/", { replace: true });
    const join = () => { setInMeeting(true); room.join(name.trim()); };
    const leave = () => { room.leave(); media.stopAll(); exit(); };
    const toggle = (next) => setPanel(current => (current === next ? null : next));

    const copyInvite = async () => {
        try {
            await navigator.clipboard.writeText(`${window.location.origin}/${code}`);
            setCopied("Invite link copied");
        } catch {
            setCopied("Copy the address from your browser to invite people");
        }
        setTimeout(() => setCopied(""), 3000);
    };

    if (!live) {
        return <Lobby media={media} preview={preview} name={name} setName={setTypedName} onJoin={join} onBack={exit} joinError={room.status === "rejected" ? room.error : ""} />;
    }

    const tile = (person) => (
        <VideoTile key={person.id} stream={person.stream} name={person.username} isSelf={person.isSelf} video={person.video} audio={person.audio} screen={person.screen} connection={person.connection} />
    );
    const online = room.status === "connected";

    return (
        <div className={`${styles.meetVideoContainer} ${panel ? styles.withPanel : ""}`}>
            <header className={styles.meetingHeader}>
                <div className={styles.meetingInfo}>
                    <span className={styles.meetingMark}>✦</span>
                    <div><h1 className={styles.meetingHeaderTitle}>{code}</h1><p className={styles.meetingHeaderMeta}>{people.length} {people.length === 1 ? "person" : "people"} here</p></div>
                    <button type="button" className={styles.inviteButton} onClick={copyInvite}><LinkIcon /><span>Copy invite</span></button>
                </div>
                <div className={`${styles.connection} ${online ? "" : styles.connectionWarn}`} role="status"><span />{online ? "Connected" : room.status === "connecting" ? "Connecting…" : "Reconnecting…"}</div>
            </header>

            <main className={styles.stageArea}>
                <div ref={stage} className={styles.stage} style={{ "--tile-w": `${grid.width}px`, "--tile-h": `${grid.height}px` }}>
                    {presenter ? tile(presenter) : people.map(tile)}
                </div>
                {presenter && <div className={styles.filmstrip}>{people.filter(p => p.id !== presenter.id).map(tile)}</div>}
                {(room.error || media.error || copied || (online && people.length === 1)) && (
                    <div className={styles.toast} role="status">
                        {room.error || media.error || copied || "You’re the only one here. Copy the invite link to bring people in."}
                        {media.error && !room.error && <button type="button" onClick={media.clearError}>Dismiss</button>}
                    </div>
                )}
            </main>

            {panel === "chat" && <ChatPanel messages={room.messages} clientKey={room.clientKey} online={online} onSend={room.sendMessage} onClose={() => setPanel(null)} draft={draft} setDraft={setDraft} />}
            {panel === "people" && <PeoplePanel people={people} onClose={() => setPanel(null)} />}

            <nav className={styles.controlBar} aria-label="Call controls">
                <Control label={media.audioOn ? "Mute microphone" : "Unmute microphone"} off={!media.audioOn} onClick={() => media.toggle("audio")}>{media.audioOn ? <MicIcon /> : <MicOffIcon />}</Control>
                <Control label={media.videoOn ? "Turn camera off" : "Turn camera on"} off={!media.videoOn} onClick={() => media.toggle("video")}>{media.videoOn ? <VideocamIcon /> : <VideocamOffIcon />}</Control>
                {media.canShare && <Control label={media.sharing ? "Stop screen sharing" : "Share screen"} active={media.sharing} onClick={media.toggleScreen}>{media.sharing ? <StopScreenShareIcon /> : <ScreenShareIcon />}</Control>}
                <Control label="Show people" active={panel === "people"} onClick={() => toggle("people")}><PeopleIcon /></Control>
                <Badge badgeContent={room.unread} max={99} color="error">
                    <Control label={panel === "chat" ? "Hide chat" : "Open chat"} active={panel === "chat"} onClick={() => toggle("chat")}><ChatIcon /></Control>
                </Badge>
                <Control label="Leave call" danger onClick={leave}><CallEndIcon /></Control>
            </nav>
        </div>
    );
}

export default function VideoMeetComponent() {
    const { url } = useParams();
    const code = normalizeRoomCode(url);
    if (!code) return <Navigate to="/" replace />;
    if (code !== url) return <Navigate to={`/${encodeURIComponent(code)}`} replace />;
    return <MeetingRoom key={code} code={code} />;
}
