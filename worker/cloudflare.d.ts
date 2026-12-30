/**
 * The few parts of Cloudflare's runtime that worker/ uses, on top of the DOM
 * types. `npx wrangler types` generates all of them (over 10,000 lines).
 */
type DurableObjectState = {
	/** The name it was asked for by (`getByName`). */
	id: { name?: string };
	storage: {
		sql: {
			exec<Row = Record<string, unknown>>(
				query: string,
				...values: (string | number | null)[]
			): { toArray(): Row[] };
		};
		transactionSync<T>(work: () => T): T;
	};
	acceptWebSocket(socket: WebSocket): void;
	getWebSockets(): WebSocket[];
	setWebSocketAutoResponse(pair: WebSocketRequestResponsePair): void;
};

declare class WebSocketRequestResponsePair {
	constructor(request: string, response: string);
}

declare class WebSocketPair {
	0: WebSocket;
	1: WebSocket;
}

interface WebSocket {
	serializeAttachment(value: unknown): void;
	/** `null` when nothing was attached. */
	deserializeAttachment(): unknown;
}

interface ResponseInit {
	webSocket?: WebSocket;
}

declare module "cloudflare:workers" {
	export abstract class DurableObject<Env> {
		constructor(ctx: DurableObjectState, env: Env);
		protected ctx: DurableObjectState;
		protected env: Env;
		fetch?(request: Request): Promise<Response>;
		webSocketMessage?(socket: WebSocket, message: string | ArrayBuffer): Promise<void>;
	}
}
