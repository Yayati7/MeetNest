import React, { useCallback, useContext, useEffect, useState } from 'react'
import withAuth from '../utils/withAuth'
import { AuthContext } from '../contexts/AuthContext'
import { useNavigate } from 'react-router-dom'
import "../App.css";
import { errorMessage } from '../utils/api'
import { normalizeRoomCode } from '../utils/roomCode'

import HomeIcon from '@mui/icons-material/Home'

const formatDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

function MeetingCard({ meeting }) {
  const { authedGet } = useContext(AuthContext);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState(null);
  const [error, setError] = useState("");
  const code = normalizeRoomCode(meeting.meetingCode);

  const toggleChat = async () => {
    setOpen(!open);
    if (open || chat) return;
    setError("");
    try {
      setChat((await authedGet(`/users/history/${meeting._id}/messages`)).messages);
    } catch (e) {
      setError(errorMessage(e, "Couldn’t load this chat."));
    }
  };

  return (
    <article className="historyCard">
      <p className="historyCode">Code: <span>{meeting.meetingCode}</span></p>
      <p className="historyDate">{formatDate(meeting.date)}</p>
      <div className="historyActions">
        {meeting.messageCount > 0 && <button type="button" aria-expanded={open} onClick={toggleChat}>{open ? "Hide chat" : `View chat (${meeting.messageCount})`}</button>}
        {code && <button type="button" onClick={() => navigate(`/${encodeURIComponent(code)}`)}>Rejoin</button>}
      </div>
      {open && (
        <div className="historyChat">
          {error && <p role="alert">{error}</p>}
          {!error && !chat && <p>Loading chat…</p>}
          {chat?.map(m => <p key={m.id}><strong>{m.sender}</strong> <time>{formatDate(m.at)}</time><br />{m.text}</p>)}
        </div>
      )}
    </article>
  );
}

function History() {
  const { authedGet } = useContext(AuthContext);
  const [meetings, setMeetings] = useState(null);
  const [error, setError] = useState("");
  const routeTo = useNavigate();

  const load = useCallback(async () => {
    setError("");
    try {
      setMeetings((await authedGet("/users/history")).meetings);
    } catch (e) {
      setError(errorMessage(e, "Couldn’t load your history."));
    }
  }, [authedGet]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="historyRoot">

      <header className="historyNav">
        <button type="button" className="historyBack" onClick={() => routeTo("/home")}>
          <HomeIcon />
          <span>Back to Home</span>
        </button>
        <h2 className="historyTitle">Meeting History</h2>
      </header>

      <div className="historyContent">
        {error ? (
          <div className="historyEmpty" role="alert"><p>{error}</p><button type="button" className="retryButton" onClick={load}>Try again</button></div>
        ) : !meetings ? (
          <>
            <span className="srOnly" role="status">Loading your meetings…</span>
            {[0, 1, 2].map(i => <div key={i} className="historyCard skeleton" aria-hidden="true" />)}
          </>
        ) : meetings.length ? (
          meetings.map(meeting => <MeetingCard key={meeting._id} meeting={meeting} />)
        ) : (
          <div className="historyEmpty">
            <p>No meetings yet</p>
            <span>Meetings you join while signed in will appear here</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default withAuth(History)
