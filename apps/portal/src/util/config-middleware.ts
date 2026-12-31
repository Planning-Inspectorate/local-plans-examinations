import type { Handler } from 'express';

/**
 * Add configuration values to locals.
 */
export function addLocalsConfiguration(clarityId?: string, environment = 'local', googleAnalyticsId?: string): Handler {
	return (req, res, next) => {
		const path = req.path;
		const cookieConsent = req.cookies?.cookie_consent;

		const links = [
			{
				text: 'Guidance',
				href: '/guidance'
			},
			{
				text: 'Manage users',
				href: '/manage-users'
			},
			{
				text: 'Sign out',
				href: '/logout'
			}
		];

		res.locals.config = {
			styleFile: 'style.css?v=80f235ea',
			cspNonce: res.locals.cspNonce,
			environmentBanner: environment === 'training',
			headerTitle: 'Submit development plans',
			footerLinks: [
				{
					text: 'Contact',
					href: '/contact'
				},
				{
					text: 'Privacy',
					href: 'https://www.gov.uk/government/publications/planning-inspectorate-privacy-notices/customer-privacy-notice'
				},
				{
					text: 'Cookies',
					href: '/cookies'
				},
				{
					text: 'Accessibility statement',
					href: '/accessibility-statement'
				},
				{
					text: 'Terms and conditions',
					href: '/terms-and-conditions'
				}
			],
			primaryNavigationLinks: links.map((l) => {
				const link = { current: false, ...l };
				link.current = link.href === path;
				return link;
			}),
			clarityId: cookieConsent === 'accept' ? clarityId : undefined,
			googleAnalyticsId: cookieConsent === 'accept' ? googleAnalyticsId : undefined
		};

		if (cookieConsent === 'accept' || cookieConsent === 'reject') {
			res.locals.cookieConsent = cookieConsent;
		}

		next();
	};
}
