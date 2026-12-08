import axios from "axios";
import server from "./environment";

export const client = axios.create({ baseURL: `${server}/api/v1`, timeout: 15000 });
export const withToken = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

export function errorMessage(error, fallback = "That didn’t work. Please try again.") {
    if (error?.response?.data?.message) return error.response.data.message;
    if (error?.code === "ECONNABORTED") return "The server took too long to respond. Please try again.";
    if (error?.request && !error.response) return "Can’t reach the MeetNest server. Check your connection and try again.";
    if (error?.response?.status >= 500) return "The MeetNest server is unavailable right now. Please try again shortly.";
    return fallback;
}
