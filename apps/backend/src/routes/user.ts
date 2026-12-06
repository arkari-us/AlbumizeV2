import {
	Type,
	FastifyPluginAsyncTypebox,
} from "@fastify/type-provider-typebox";
import axios from "axios";
import querystring from "node:querystring";
import { upsertOptions } from "./constants";
import { User } from "../schemas/User";

function createStateString() {
	var state = "";
	const charset =
		"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
	for (var i = 0; i < 16; i++) {
		state += charset.charAt(Math.floor(Math.random() * charset.length));
	}

	return state;
}

export const userRoutes: FastifyPluginAsyncTypebox = async function (
	fastify,
	opts,
) {
	//user data
	fastify.get("", async (request, reply) => {
		if (!request.session || !request.session.userId) {
			return reply.send({ data: { userid: "", username: "" } });
		}

		return reply.send({
			data: {
				userid: request.session.userId,
				username: request.session.userName,
			},
			status: 200,
		});
	});

	//logout
	fastify.delete("/", async (request, reply) => {
		request.session.userId = undefined;
		request.session.userName = undefined;
		request.session.accessToken = undefined;
		request.session.refreshToken = undefined;
		request.session.expires = undefined;

		return reply.send({ data: { userid: "", username: "" }, status: 200 });
	});

	fastify.get("/auth", async (request, reply) => {
		const state = createStateString();
		const query = querystring.stringify({
			response_type: "code",
			client_id: process.env.CLIENT_ID,
			scope: "playlist-read-private user-read-private playlist-modify-private",
			redirect_uri: process.env.REDIRECT_URI,
			state: state,
		});

		request.session.authState = state;
		return reply.redirect(
			"https://accounts.spotify.com/authorize?" + query,
		);
	});

	fastify.delete("/auth", async (request, reply) => {
		const userId = request.session?.userId;
		if (!userId) {
			return reply.status(401).send({ err: "No session", status: 401 });
		}

		await User.findOneAndDelete({ userid: userId });
		await request.session.destroy();

		return reply
			.clearCookie("sessionId", {
				domain: process.env.COOKIE_DOMAIN,
				path: process.env.COOKIE_PATH,
				secure: true,
				httpOnly: true,
			})
			.send(true);
	});

	fastify.get("/auth/callback", async (request, reply) => {
		const query = querystring.parse(request.url.split("?")[1]);

		if (
			!request.session.authState ||
			request.session.authState !== query.state
		) {
			return reply
				.status(400)
				.send({ err: "State mismatch", status: 400 });
		}

		request.session.authState = undefined;
		const authCode = query.code;

		const headers = {
			Accept: "application/json",
			"Content-Type": "application/x-www-form-urlencoded",
		};

		const postQuery = {
			grant_type: "authorization_code",
			code: authCode,
			redirect_uri: process.env.REDIRECT_URI,
			client_id: process.env.CLIENT_ID,
			client_secret: process.env.CLIENT_SECRET,
		};

		const spotifyKeys = await axios.post(
			"https://accounts.spotify.com/api/token",
			querystring.stringify(postQuery),
			{ headers },
		);

		if (!spotifyKeys.data.access_token || !spotifyKeys.data.refresh_token) {
			return reply.status(500).send({
				err: "Error requesting Spotify access tokens",
				status: 500,
			});
		}

		//get user id (to be used as mongodb _id) and username (to display on front end)
		const profile = await axios.get("https://api.spotify.com/v1/me", {
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json",
				Authorization: "Bearer " + spotifyKeys.data.access_token,
			},
		});

		if (!profile.data.id || !profile.data.display_name) {
			return reply.status(500).send({
				err: "Error requesting Spotify user profile",
				status: 500,
			});
		}

		const userid = profile.data.id;
		const username = profile.data.display_name;

		request.session.refreshToken = spotifyKeys.data.refresh_token;
		request.session.accessToken = spotifyKeys.data.access_token;
		request.session.expires =
			new Date().getTime() + spotifyKeys.data.expires_in * 1000;

		const keys = {
			userid: userid,
			username: username,
			expires: new Date().getTime() + 60 * 60 * 1000, //one hour in milliseconds
		};

		const doc = await User.findOneAndUpdate(
			{ userid },
			{ $set: keys },
			upsertOptions,
		);

		if (doc) {
			request.session.userId = userid;
			request.session.userName = username;

			return reply.redirect(process.env.CLIENT_URI ?? "");
		} else {
			return reply.status(500).send({
				err: "Failed to insert/update user record",
				status: 500,
			});
		}
	});
};
