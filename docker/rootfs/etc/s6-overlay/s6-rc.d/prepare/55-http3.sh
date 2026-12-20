#!/command/with-contenv bash
# shellcheck shell=bash

# This command reads the `ENABLE_HTTP3` env var and will either enable
# or disable the QUIC listeners and the Alt-Svc header in all nginx configs.
# Runs after 50-ipv6.sh: IPv6 QUIC listeners stay disabled when IPv6 is disabled.

set -e

log_info 'HTTP/3 ...'

process_folder () {
	FILES=$(find "$1" -type f -name "*.conf")
	SED_REGEX=

	if [ "$(is_true "${ENABLE_HTTP3:-}")" = '1' ]; then
		echo "Enabling HTTP/3 in hosts in: $1"
		if [ "$(is_true "${DISABLE_IPV6:-}")" = '1' ]; then
			SED_REGEX='s/^(\s*)#listen (443 quic)/\1listen \2/g;s/^(\s*)#more_set_headers '"'"'Alt-Svc:/\1more_set_headers '"'"'Alt-Svc:/g'
		else
			SED_REGEX='s/^(\s*)#listen ((\[::\]:)?443 quic)/\1listen \2/g;s/^(\s*)#more_set_headers '"'"'Alt-Svc:/\1more_set_headers '"'"'Alt-Svc:/g'
		fi
	else
		echo "Disabling HTTP/3 in hosts in: $1"
		SED_REGEX='s/^(\s*)listen ((\[::\]:)?443 quic)/\1#listen \2/g;s/^(\s*)more_set_headers '"'"'Alt-Svc:/\1#more_set_headers '"'"'Alt-Svc:/g'
	fi

	for FILE in $FILES
	do
		TMPFILE="${FILE}.tmp"

		if is_mounted "${FILE}"; then
			echo "WARNING: skipping ${FILE} — mounted file" >&2
		elif sed -E "$SED_REGEX" "$FILE" > "$TMPFILE" && [ -s "$TMPFILE" ]; then
			mv "$TMPFILE" "$FILE"
		else
			echo "WARNING: skipping ${FILE} — sed produced empty output" >&2
			rm -f "$TMPFILE"
		fi
	done

	# ensure the files are still owned by the npm user
	chown -R "$PUID:$PGID" "$1"
}

process_folder /etc/nginx/conf.d
process_folder /data/nginx
