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
		# The web app keeps its sign-in in cookies its own script can read (FrontEnd-React/src/utils/auth.ts), so what a page may load and
		# run is limited: a script only from this site and from the services the app uses (Google sign-in, Google Maps for the live bus
		# map, Cloudflare Turnstile, Razorpay checkout for subscription payments). A new service the app talks to is added here, or the browser refuses it.
		#  - style-src 'unsafe-inline': the components set styles on elements; scripts get no such exception.
		#  - img-src https:: photos and logos may come from any https address; an image cannot run anything.
		#  - frame-ancestors 'self' (with X-Frame-Options for old browsers): nobody else may put the app in a frame.
		#  - frame-src blob: / 'self': the diary's PDF preview; the rest are the sign-in and the captcha boxes.
		header {
			X-Content-Type-Options nosniff
			Referrer-Policy strict-origin-when-cross-origin
			X-Frame-Options SAMEORIGIN
			Content-Security-Policy "default-src 'self'; script-src 'self' https://checkout.razorpay.com https://accounts.google.com/gsi/client https://challenges.cloudflare.com https://*.googleapis.com https://*.gstatic.com https://*.google.com blob:; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' wss://{host} https://*.razorpay.com https://accounts.google.com/gsi/ https://challenges.cloudflare.com https://*.googleapis.com https://*.gstatic.com https://*.google.com data: blob:; frame-src 'self' blob: https://*.razorpay.com https://accounts.google.com/gsi/ https://challenges.cloudflare.com https://*.google.com; worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self' https://*.razorpay.com; frame-ancestors 'self'"
		}
		# Built files carry a hash in their name, so they never change; the page that names them must be asked for again.
		@built path /assets/*
		header @built Cache-Control "public, max-age=31536000, immutable"
		@page not path /assets/*
		header @page Cache-Control "no-cache"
		try_files {path} /index.html
		file_server
	}
}

# The help guide (docs-site/), at docs.<domain>: plain files only, all public.
(docs) {
	encode zstd gzip
	@slash path_regexp slash ^(/[a-z0-9-]+)/$
	redir @slash {re.slash.1} permanent

	root * /srv-docs
	header X-Content-Type-Options nosniff
	header Referrer-Policy strict-origin-when-cross-origin
	header X-Frame-Options SAMEORIGIN
	@hashed path /_next/static/*
	header @hashed Cache-Control "public, max-age=31536000, immutable"
	@pictures path /shots/*
	header @pictures Cache-Control "public, max-age=86400"
	@changing not path /_next/static/* /shots/*
	header @changing Cache-Control "no-cache"
	@markdown path /md/*
	header @markdown Content-Type "text/markdown; charset=utf-8"
	try_files {path} {path}.html {path}/index.html
	file_server
}
