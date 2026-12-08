import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { client, withToken } from "../utils/api";

export const AuthContext = createContext({});

export const AuthProvider = ({ children }) => {
    // A stored token renders signed-in pages immediately; it is verified in the background.
    const [token, setToken] = useState(() => localStorage.getItem("token"));
    const [user, setUser] = useState(null);

    const signIn = useCallback(({ token: next, user: nextUser }) => {
        localStorage.setItem("token", next);
        setToken(next);
        setUser(nextUser);
    }, []);

    const clearSession = useCallback(() => {
        localStorage.removeItem("token");
        setToken(null);
        setUser(null);
    }, []);

    useEffect(() => {
        if (!token || user) return undefined;
        let active = true;
        client.get("/users/me", withToken(token))
            .then(res => active && setUser(res.data.user))
            // Only a real rejection signs the user out; a network blip does not.
            .catch(error => active && error.response?.status === 401 && clearSession());
        return () => { active = false; };
    }, [token, user, clearSession]);

    // Keep tabs in step when another one signs in or out.
    useEffect(() => {
        const sync = (event) => {
            if (event.key !== "token") return;
            setToken(event.newValue);
            setUser(null);
        };
        window.addEventListener("storage", sync);
        return () => window.removeEventListener("storage", sync);
    }, []);

    const handleLogin = useCallback(async (username, password, linkCode) => {
        const res = await client.post("/users/login", { username, password, linkCode });
        signIn(res.data);
    }, [signIn]);

    const handleRegister = useCallback(async (name, username, password) => {
        const res = await client.post("/users/register", { name, username, password });
        signIn(res.data);
    }, [signIn]);

    const handleGoogleExchange = useCallback(async (code, nonce) => {
        const res = await client.post("/users/google/exchange", { code, nonce });
        signIn(res.data);
    }, [signIn]);

    const logout = useCallback(() => {
        if (token) client.post("/users/logout", null, withToken(token)).catch(() => {});
        clearSession();
    }, [token, clearSession]);

    const authedGet = useCallback(async (path) => {
        try {
            return (await client.get(path, withToken(token))).data;
        } catch (error) {
            if (error.response?.status === 401) clearSession();
            throw error;
        }
    }, [token, clearSession]);

    const data = useMemo(() => ({ token, user, handleLogin, handleRegister, handleGoogleExchange, logout, authedGet }),
        [token, user, handleLogin, handleRegister, handleGoogleExchange, logout, authedGet]);

    return <AuthContext.Provider value={data}>{children}</AuthContext.Provider>;
};
