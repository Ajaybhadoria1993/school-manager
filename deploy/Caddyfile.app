# What a school's address serves, the same on the live and the test server: the API, the public website and the web app.
(app) {
	encode zstd gzip

	@api path /api/* /socket.io/* /health
	handle @api {
		reverse_proxy {$API_UPSTREAM:api:5000} {
			# The visitor's own address, also when another Caddy of ours stands in front (the test server).
			header_up X-Forwarded-For {client_ip}
		}
	}

	# The public website (website/). An address it has a file for is served from it: "/" is the landing page and /privacy is
	# privacy.html. Every other address belongs to the web app below, so the two must never name the same page.
	@slash path_regexp slash ^(/(?:features(?:/[a-z-]+)?|pricing|about|contact|faq|security|privacy|terms|refund-policy|data-deletion))/$
	redir @slash {re.slash.1} permanent

	@site file {
		root /srv-site
		try_files {path} {path}.html {path}/index.html
	}
	handle @site {
		root * /srv-site
		header X-Content-Type-Options nosniff
		header Referrer-Policy strict-origin-when-cross-origin
		header X-Frame-Options SAMEORIGIN
		@hashed path /_next/static/*
		header @hashed Cache-Control "public, max-age=31536000, immutable"
		@changing not path /_next/static/*
		header @changing Cache-Control "no-cache"
		try_files {path} {path}.html {path}/index.html
		file_server
	}

	handle {
		root * /srv
		# Built files carry a hash in their name, so they never change; the page that names them must be asked for again.
		@built path /assets/*
		header @built Cache-Control "public, max-age=31536000, immutable"
		@page not path /assets/*
		header @page Cache-Control "no-cache"
		try_files {path} /index.html
		file_server
	}
}
