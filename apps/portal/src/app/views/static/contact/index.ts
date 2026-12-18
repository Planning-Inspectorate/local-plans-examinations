import { Router as createRouter } from 'express';
import type { IRouter, Request, Response } from 'express';

function getContactPage(req: Request, res: Response): void {
	res.render('views/static/contact/contact.njk');
}

export function createContactRoutes(): IRouter {
	const router = createRouter();

	router.get('/contact', getContactPage);

	return router;
}
