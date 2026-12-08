import React, { memo, useEffect, useRef, useState } from "react";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import ScreenShareIcon from "@mui/icons-material/ScreenShare";
import styles from "../styles/videoComponent.module.css";

const CONNECTION_LABEL = { disconnected: "Reconnecting…", failed: "Connection failed. Retrying…" };

function VideoTile({ stream, name, isSelf, video, audio, screen, connection }) {
    const ref = useRef(null);
    const [blocked, setBlocked] = useState(false);

    useEffect(() => {
        const element = ref.current;
        if (!element || !stream) return;
        if (element.srcObject !== stream) element.srcObject = stream;
        element.play()?.catch(error => error.name === "NotAllowedError" && setBlocked(true));
    }, [stream]);

    const showVideo = video || screen;
    const waiting = !isSelf && connection !== "connected";
    const label = isSelf ? "You" : name;

    return (
        <div className={`${styles.videoTile} ${screen ? styles.screenTile : ""}`} data-testid="tile" data-name={label}>
            <video ref={ref} autoPlay playsInline muted={isSelf} className={`${isSelf && !screen ? styles.mirrored : ""} ${showVideo ? "" : styles.hidden}`} />
            {!showVideo && <div className={styles.avatarLarge} aria-hidden="true">{(name?.[0] || "?").toUpperCase()}</div>}
            {waiting && <div className={styles.tileStatus} role="status">{CONNECTION_LABEL[connection] || "Connecting…"}</div>}
            {blocked && <button type="button" className={styles.unblock} onClick={() => ref.current.play().then(() => setBlocked(false))}>Tap to hear {name}</button>}
            <div className={styles.namePill}>
                {screen && <ScreenShareIcon aria-label="Presenting" />}
                <span className={styles.nameText}>{label}</span>
                <span className={audio ? styles.on : styles.off} aria-label={audio ? "Microphone on" : "Muted"}>{audio ? <MicIcon /> : <MicOffIcon />}</span>
            </div>
        </div>
    );
}

export default memo(VideoTile);
