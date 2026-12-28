/** Stands in for Cloudflare's own module in the unit tests (vite.config.ts). */
export class DurableObject<Env> {
	constructor(
		protected ctx: DurableObjectState,
		protected env: Env,
	) {}
}
