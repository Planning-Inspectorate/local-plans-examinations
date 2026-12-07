import type { Handler } from 'express';
import { ENVIRONMENT_NAME } from '../app/config.ts';

const UAT_FEEDBACK_URL =
	'https://forms.cloud.microsoft.mcas.ms/Pages/ResponsePage.aspx?id=mN94WIhvq0iTIpmM5VcIja_y9j6xuyxCuEdC228bx2ZUN1NGUVM1STRKRUg2TDZBTUpZNlcwQThBVC4u';

/**
 * Add configuration values to locals.
 */
export function addLocalsConfiguration(clarityId?: string, googleAnalyticsId?: string, environment?: string): Handler {
	return (req, res, next) => {
		res.locals.config = {
			styleFile: 'style-b3f1185f.css',
			headerTitle: 'Manage development plans',
			clarityId,
			googleAnalyticsId,
			uatFeedbackBanner: environment === ENVIRONMENT_NAME.TRAINING,
			uatFeedbackUrl: UAT_FEEDBACK_URL
		};
		next();
	};
}
