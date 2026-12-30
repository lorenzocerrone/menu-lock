/**
 * The live connection to the household's server (worker/). The store works
 * without it: changes wait there and are sent, in order, whenever there is a
 * connection. A change is forgotten only once the server says it has it, so a
 * lost answer means sending it again, which the server recognises by its id.
 */
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { RECIPES, type ServerMessage } from "../lib/household";
import { toast } from "../ui/toast";
import { api } from "./api";
import { checkSession, letIn } from "./session";
import type { AppStore } from "./store";

/** The parts of a WebSocket used here, so tests can stand in for one. */
export type Socket = {
	send(text: string): void;
	close(): void;
	onmessage: ((event: { data: string }) => void) | null;
	onclose: (() => void) | null;
};

export type Sync = {
	/** The app is looked at again, or the phone is back online: see whether the connection still works. */
	wake(): void;
	/** The phone says it is offline. */
	lost(): void;
	/** Ask the server for a sign of life, so a connection that died quietly is noticed. */
	ping(): void;
};

const FIRST_RETRY = 1_000;
const LAST_RETRY = 30_000;
/** No answer for this long: the connection is dead, whatever the browser says. */
const PATIENCE = 8_000;
/** Short breaks aren't worth telling anyone about. */
const OFFLINE_AFTER = 3_000;

export function startSync(
	store: AppStore,
	{
		open,
		onOffline,
		onLost = () => {},
		onRefused = () => {},
	}: {
		open: () => Socket;
		onOffline: (offline: boolean) => void;
		/** A connection could not be made, or broke. */
		onLost?: () => void;
		/** The server can't use one of the changes. */
		onRefused?: () => void;
	},
): Sync {
	type Timer = ReturnType<typeof setTimeout> | undefined;
	let socket: Socket | null = null;
	/** The server's state has arrived on this connection. */
	let ready = false;
	/** The changes sent on this connection. */
	let sent = new Set<string>();
	let wait = FIRST_RETRY;
	let retry: Timer;
	let silence: Timer;
	let offline: Timer;

	const expectAnswer = () => {
		silence ??= setTimeout(drop, PATIENCE);
	};
	const answered = () => {
		clearTimeout(silence);
		silence = undefined;
	};

	const flush = () => {
		if (!socket || !ready) return;
		const { waiting, today, reset } = store.getState();
		for (const batch of waiting) {
			if (sent.has(batch.id)) continue;
			sent.add(batch.id);
			socket.send(JSON.stringify({ ...batch, today, reset }));
		}
		if (waiting.length > 0) expectAnswer();
	};

	const connect = () => {
		clearTimeout(retry);
		if (socket) return;
		const mine = open();
		socket = mine;
		ready = false;
		sent = new Set();
		expectAnswer();
		mine.onmessage = ({ data }) => {
			if (mine !== socket) return;
			answered();
			if (data !== "pong") {
				const message = JSON.parse(data) as ServerMessage;
				if (message.type === "refused") onRefused();
				else if (!ready) {
					ready = true;
					wait = FIRST_RETRY;
					clearTimeout(offline);
					offline = undefined;
					onOffline(false);
				}
				store.getState().receive(message);
			}
			flush();
		};
		mine.onclose = () => {
			if (mine === socket) drop();
		};
	};

	function drop() {
		answered();
		const old = socket;
		socket = null;
		ready = false;
		old?.close();
		offline ??= setTimeout(() => onOffline(true), OFFLINE_AFTER);
		clearTimeout(retry);
		retry = setTimeout(connect, wait);
		wait = Math.min(wait * 2, LAST_RETRY);
		onLost();
	}

	const ping = () => {
		if (!socket || !ready) return;
		socket.send("ping");
		expectAnswer();
	};

	store.subscribe((state, before) => {
		if (state.waiting !== before.waiting) flush();
	});
	connect();

	return {
		wake: () => {
			wait = FIRST_RETRY;
			if (socket) ping();
			else connect();
		},
		lost: () => {
			if (socket) drop();
		},
		ping,
	};
}

const connection = createStore<{ offline: boolean }>()(() => ({ offline: false }));

/** True when the household's server hasn't been reachable for a few seconds. */
export function useOffline(): boolean {
	return useStore(connection, (s) => s.offline);
}

/** Connect this page to the server it came from, for as long as it is open. */
export function startLiveList(store: AppStore): void {
	const server = window.location.origin.replace(/^http/, "ws");
	const sync = startSync(store, {
		open: () => {
			// Which of the household's own recipes this phone has, so they come only if they changed.
			const { rev } = store.getState().own;
			const have = rev === "" ? {} : { [RECIPES]: rev };
			return new WebSocket(server + api("household", have)) as Socket;
		},
		onOffline: (offline) => {
			connection.setState({ offline });
			if (!offline) letIn();
		},
		onLost: () => void checkSession(), // an expired login refuses the connection too, as does the list of people, or another household
		onRefused: () => toast("A change couldn't be saved"),
	});
	window.addEventListener("online", sync.wake);
	window.addEventListener("offline", sync.lost);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") sync.wake();
	});
	setInterval(() => {
		if (document.visibilityState === "visible") sync.ping();
	}, 25_000);
}
