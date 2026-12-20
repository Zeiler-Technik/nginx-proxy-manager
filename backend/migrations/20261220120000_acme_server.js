import { migrate as logger } from "../logger.js";

const migrateName = "acme_server";

/**
 * Migrate
 *
 * @see http://knexjs.org/#Schema
 *
 * @param   {Object} knex
 * @returns {Promise}
 */
const up = (knex) => {
	logger.info(`[${migrateName}] Migrating Up...`);

	return knex.schema
		.createTable("acme_server", (table) => {
			table.increments().primary();
			table.dateTime("created_on").notNull();
			table.dateTime("modified_on").notNull();
			table.integer("is_deleted").notNull().unsigned().defaultTo(0);
			table.string("name", 100).notNull();
			table.string("directory_url", 255).notNull();
			table.string("eab_kid", 255).nullable();
			table.text("eab_hmac_key").nullable();
			table.text("ca_bundle").nullable();
			table.json("meta").notNull();
		})
		.then(() => {
			logger.info(`[${migrateName}] acme_server Table created`);
		});
};

/**
 * Undo Migrate
 *
 * @param   {Object} knex
 * @returns {Promise}
 */
const down = (knex) => {
	logger.info(`[${migrateName}] Migrating Down...`);

	return knex.schema.dropTable("acme_server").then(() => {
		logger.info(`[${migrateName}] acme_server Table dropped`);
	});
};

export { down, up };
