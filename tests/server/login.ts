/** Logins for several people at once, signed as Cloudflare Access signs them, with keys served in its place. */
import { createServer } from "node:http";

const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

export async function fakeAccess(port: number) {
	const team = `http://localhost:${port}`;
	const keys = await crypto.subtle.generateKey(
		{ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
		true,
		["sign", "verify"],
	);
	const jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "k1" };
	const server = createServer((_, answer) => answer.end(JSON.stringify({ keys: [jwk] })));
	await new Promise<void>((done) => server.listen(port, done));

	/** What Access adds to the requests of `<who>@example.com`. */
	async function login(who: string): Promise<Record<string, string>> {
		const exp = Date.now() / 1000 + 3600;
		const signed = [
			{ alg: "RS256", kid: "k1" },
			{ email: `${who}@example.com`, iss: team, aud: ["app"], exp },
		]
			.map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
			.join(".");
		const signature = await crypto.subtle.sign(RSA, keys.privateKey, Buffer.from(signed));
		return {
			"Cf-Access-Jwt-Assertion": `${signed}.${Buffer.from(signature).toString("base64url")}`,
		};
	}
	/** For the server: trust these logins, and only these. */
	const vars = { NO_LOGIN: "", ACCESS_TEAM: team, ACCESS_AUD: "app" };
	return { login, vars, close: () => void server.close() };
}

/** A person for the list of people. */
export const person = (id: string, name: string, household: string) => ({
	id,
	name,
	emails: [`${id}@example.com`],
	household,
});
export const MILL = { id: "mill", name: "Mill Street", time_zone: "Europe/London" };
export const peopleList = (people: object[], households?: object[]) =>
	JSON.stringify({ households, people });
