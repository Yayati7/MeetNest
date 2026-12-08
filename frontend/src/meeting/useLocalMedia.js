import { useCallback, useEffect, useRef, useState } from "react";

const DEVICE = { audio: "microphone", video: "camera" };

export function describeMediaError(error, device) {
    switch (error?.name) {
        case "NotAllowedError":
        case "SecurityError":
            return `Access to your ${device} is blocked. Allow it from the icon in your browser’s address bar, then try again.`;
        case "NotFoundError":
        case "OverconstrainedError":
            return `No ${device} was found on this device.`;
        case "NotReadableError":
        case "AbortError":
            return `Your ${device} is busy. Close other apps using it, then try again.`;
        default:
            return `Your ${device} couldn’t be started.`;
    }
}

export default function useLocalMedia() {
    const [tracks, setTracks] = useState({ audio: null, video: null, screen: null });
    const [enabled, setEnabled] = useState({ audio: true, video: true });
    const [requesting, setRequesting] = useState(true);
    const [error, setError] = useState("");
    const tracksRef = useRef(tracks);
    const mounted = useRef(true);
    const generation = useRef(0);

    const setTrack = useCallback((slot, track) => {
        tracksRef.current = { ...tracksRef.current, [slot]: track };
        setTracks(tracksRef.current);
    }, []);

    const adopt = useCallback((slot, track) => {
        track.onended = () => {
            if (tracksRef.current[slot] === track) setTrack(slot, null);
        };
        setTrack(slot, track);
    }, [setTrack]);

    const request = useCallback(async (kinds) => {
        if (!navigator.mediaDevices?.getUserMedia) {
            setError("Camera and microphone need a secure (HTTPS) page in a supported browser.");
            setRequesting(false);
            return;
        }
        const run = generation.current;
        const failures = [];
        let streams = [];
        const constraints = Object.fromEntries(kinds.map(kind => [kind, true]));
        try {
            streams = [await navigator.mediaDevices.getUserMedia(constraints)];
        } catch (combined) {
            // One missing or busy device must not take the other one with it.
            for (const kind of kinds) {
                try {
                    streams.push(await navigator.mediaDevices.getUserMedia({ [kind]: true }));
                } catch (failure) {
                    failures.push(describeMediaError(failure, DEVICE[kind]));
                }
            }
        }
        const acquired = streams.flatMap(stream => stream.getTracks());
        if (!mounted.current || run !== generation.current) {
            acquired.forEach(track => track.stop());
            return;
        }
        acquired.forEach(track => adopt(track.kind, track));
        setError(failures.join(" "));
        setRequesting(false);
    }, [adopt]);

    const stopAll = useCallback(() => {
        generation.current += 1;
        Object.values(tracksRef.current).forEach(track => track?.stop());
    }, []);

    useEffect(() => {
        mounted.current = true;
        request(["audio", "video"]);
        return () => {
            mounted.current = false;
            stopAll();
        };
    }, [request, stopAll]);

    const toggle = useCallback(async (kind) => {
        const track = tracksRef.current[kind];
        if (!track) {
            setEnabled(current => ({ ...current, [kind]: true }));
            await request([kind]);
            return;
        }
        track.enabled = !track.enabled;
        setEnabled(current => ({ ...current, [kind]: track.enabled }));
    }, [request]);

    const toggleScreen = useCallback(async () => {
        const current = tracksRef.current.screen;
        if (current) {
            current.stop();
            setTrack("screen", null);
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
            const [track] = stream.getVideoTracks();
            if (!mounted.current) return track.stop();
            adopt("screen", track);
            setError("");
        } catch (failure) {
            // Closing the picker also raises NotAllowedError; that is not worth an error.
            if (failure?.name !== "NotAllowedError") setError("Screen sharing couldn’t start. Please try again.");
        }
    }, [adopt, setTrack]);

    return {
        requesting,
        error,
        clearError: useCallback(() => setError(""), []),
        retry: useCallback(() => { setRequesting(true); request(["audio", "video"].filter(kind => !tracksRef.current[kind])); }, [request]),
        audioTrack: tracks.audio,
        videoTrack: tracks.screen || tracks.video,
        audioOn: Boolean(tracks.audio) && enabled.audio,
        videoOn: Boolean(tracks.video) && enabled.video,
        sharing: Boolean(tracks.screen),
        canShare: Boolean(navigator.mediaDevices?.getDisplayMedia),
        toggle,
        toggleScreen,
        stopAll
    };
}
