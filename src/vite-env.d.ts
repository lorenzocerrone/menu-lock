interface ImportMetaEnv {
	/** The branch, in a preview build (vite.config.ts). */
	readonly VITE_PREVIEW?: string;
	/** Set in the public build on GitHub Pages, which has no server behind it. */
	readonly VITE_LOCAL_ONLY?: string;
}
