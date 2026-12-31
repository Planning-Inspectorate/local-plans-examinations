import { Router as createRouter } from 'express';
import { asyncHandler } from '@planning-inspectorate/core/util';
import type { IRouter } from 'express';
import type { PortalService } from '#service';
import { checkIsAuthenticated } from '../../auth/guards.ts';
import {
	buildAddUserDetailsPage,
	buildAddUserRolePage,
	buildChangeUserDetailsPage,
	buildChangeUserRolePage,
	buildManageUsersPage,
	buildRemoveUserPage,
	buildSaveAddUserDetails,
	buildSaveAddUserRole,
	buildSaveChangeUserDetails,
	buildSaveChangeUserRole,
	buildSaveRemoveUser
} from './controller.ts';

export function createManageUsersRoutes(service: PortalService): IRouter {
	const router = createRouter({ mergeParams: true });

	router.get('/', checkIsAuthenticated, asyncHandler(buildManageUsersPage(service)));

	// the add-user journey, registered before the :userId routes so "add-user" is
	// never read as a user id
	router.get('/add-user', checkIsAuthenticated, asyncHandler(buildAddUserDetailsPage()));
	router.post('/add-user', checkIsAuthenticated, asyncHandler(buildSaveAddUserDetails()));
	router.get('/add-user/role', checkIsAuthenticated, asyncHandler(buildAddUserRolePage(service)));
	router.post('/add-user/role', checkIsAuthenticated, asyncHandler(buildSaveAddUserRole(service)));

	router.get('/:userId/details', checkIsAuthenticated, asyncHandler(buildChangeUserDetailsPage(service)));
	router.post('/:userId/details', checkIsAuthenticated, asyncHandler(buildSaveChangeUserDetails(service)));
	router.get('/:userId/role', checkIsAuthenticated, asyncHandler(buildChangeUserRolePage(service)));
	router.post('/:userId/role', checkIsAuthenticated, asyncHandler(buildSaveChangeUserRole(service)));
	router.get('/:userId/remove', checkIsAuthenticated, asyncHandler(buildRemoveUserPage(service)));
	router.post('/:userId/remove', checkIsAuthenticated, asyncHandler(buildSaveRemoveUser(service)));

	return router;
}
