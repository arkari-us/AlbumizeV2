import Fastify from "fastify";
import fp from "fastify-plugin";
import "dotenv/config.js";
import fs from "fs";

import app from "./app";

const fastify = Fastify({
	logger: true, // TODO: update to log to database
	trustProxy: "127.0.0.1",
	connectionTimeout: 120000,
	requestTimeout: 60000,
	keepAliveTimeout: 10000,
	...(process.env.ENVIRONMENT === "dev"
		? {
				https: {
					key: fs.readFileSync(
						process.env.SSL_CERT_PATH + "-key.pem" || "",
					),
					cert: fs.readFileSync(
						process.env.SSL_CERT_PATH + ".pem" || "",
					),
				},
			}
		: {}),
});

fastify.register(fp(app));

fastify.listen(
	{ port: +(process.env.API_PORT || 3000) },
	function (err, address) {
		if (err) {
			fastify.log.error(err);
			process.exit(1);
		}
	},
);
