import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, TextField } from "@mui/material";
import { normalizeRoomCode } from "../utils/roomCode";

export default function JoinForm({ autoFocus }) {
    const navigate = useNavigate();
    const [value, setValue] = useState("");
    const [error, setError] = useState("");

    const submit = (event) => {
        event.preventDefault();
        const code = normalizeRoomCode(value);
        if (!code) return setError("Enter a meeting code or paste an invite link.");
        navigate(`/${encodeURIComponent(code)}`);
    };

    return (
        <form className="joinBox" onSubmit={submit} noValidate>
            <TextField
                value={value}
                onChange={event => { setValue(event.target.value); setError(""); }}
                label="Meeting code or link"
                variant="outlined"
                fullWidth
                autoFocus={autoFocus}
                error={Boolean(error)}
                helperText={error}
            />
            <Button variant="contained" type="submit">Join</Button>
        </form>
    );
}
