import React, { useEffect, useRef, useState } from "react";
import CloseIcon from "@mui/icons-material/Close";
import SendIcon from "@mui/icons-material/Send";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import VideocamIcon from "@mui/icons-material/Videocam";
import VideocamOffIcon from "@mui/icons-material/VideocamOff";
import styles from "../styles/videoComponent.module.css";

const time = (value) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function Panel({ title, onClose, children }) {
    return (
        <aside className={styles.sidePanel} aria-label={title}>
            <header className={styles.panelHeader}>
                <h2>{title}</h2>
                <button type="button" onClick={onClose} aria-label={`Close ${title.toLowerCase()}`}><CloseIcon /></button>
            </header>
            {children}
        </aside>
    );
}

export function ChatPanel({ messages, clientKey, online, onSend, onClose, draft, setDraft }) {
    const [error, setError] = useState("");
    const [sending, setSending] = useState(false);
    const list = useRef(null);

    useEffect(() => {
        if (list.current) list.current.scrollTop = list.current.scrollHeight;
    }, [messages]);

    const submit = async (event) => {
        event.preventDefault();
        const text = draft.trim();
        if (!text || sending) return;
        setSending(true);
        setError("");
        try {
            await onSend(text);
            setDraft("");
        } catch (failure) {
            setError(failure.message);
        } finally {
            setSending(false);
        }
    };

    return (
        <Panel title="Chat" onClose={onClose}>
            <div className={styles.messages} ref={list} aria-live="polite">
                {messages.length === 0 && <p className={styles.panelEmpty}>No messages yet.<br />Say hello to the room.</p>}
                {messages.map((message, index) => {
                    const mine = message.senderKey === clientKey;
                    const grouped = messages[index - 1]?.senderKey === message.senderKey && messages[index - 1]?.sender === message.sender;
                    return (
                        <div key={message.id} className={`${styles.messageRow} ${mine ? styles.me : ""}`}>
                            {!grouped && <div className={styles.messageMeta}><strong>{mine ? "You" : message.sender}</strong><time dateTime={message.at}>{time(message.at)}</time></div>}
                            <div className={styles.messageBubble} title={time(message.at)}>{message.text}</div>
                        </div>
                    );
                })}
            </div>
            {!online && <p className={styles.panelNotice} role="status">Reconnecting. You can send once you’re back.</p>}
            {error && <p className={styles.panelNotice} role="alert">{error}</p>}
            <form className={styles.composer} onSubmit={submit}>
                <input value={draft} onChange={event => setDraft(event.target.value)} placeholder="Message everyone" aria-label="Type a message" maxLength={2000} autoFocus />
                <button type="submit" disabled={!draft.trim() || !online || sending} aria-label="Send"><SendIcon /></button>
            </form>
        </Panel>
    );
}

export function PeoplePanel({ people, onClose }) {
    return (
        <Panel title="People" onClose={onClose}>
            <ul className={styles.people}>
                {people.map(person => (
                    <li key={person.id}>
                        <span className={styles.avatar}>{(person.username?.[0] || "?").toUpperCase()}</span>
                        <span className={styles.personName}>{person.username}{person.isSelf ? " (you)" : ""}
                            {person.screen && <small>Presenting</small>}
                            {!person.isSelf && person.connection !== "connected" && <small>Connecting…</small>}
                        </span>
                        <span className={person.audio ? styles.on : styles.off} aria-label={person.audio ? "Microphone on" : "Muted"}>{person.audio ? <MicIcon /> : <MicOffIcon />}</span>
                        <span className={person.video ? styles.on : styles.off} aria-label={person.video ? "Camera on" : "Camera off"}>{person.video ? <VideocamIcon /> : <VideocamOffIcon />}</span>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}
