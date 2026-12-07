import assert from 'node:assert';
import { describe, it, mock } from 'node:test';
import { addLocalsConfiguration } from './config-middleware.ts';

describe('addLocalsConfiguration', () => {
	it('adds analytics ids to locals', () => {
		const res = {
			locals: {} as { config?: { clarityId?: string; googleAnalyticsId?: string } }
		};
		const next = mock.fn();

		addLocalsConfiguration('abc123', 'G-123')({} as any, res as any, next);

		assert.strictEqual(res.locals.config?.clarityId, 'abc123');
		assert.strictEqual(res.locals.config?.googleAnalyticsId, 'G-123');
		assert.strictEqual(next.mock.callCount(), 1);
	});

	it('enables the UAT feedback banner only in training', () => {
		const training = { locals: {} as { config?: { uatFeedbackBanner?: boolean } } };
		const prod = { locals: {} as { config?: { uatFeedbackBanner?: boolean } } };

		addLocalsConfiguration(undefined, undefined, 'training')({} as any, training as any, mock.fn());
		addLocalsConfiguration(undefined, undefined, 'prod')({} as any, prod as any, mock.fn());

		assert.strictEqual(training.locals.config?.uatFeedbackBanner, true);
		assert.strictEqual(prod.locals.config?.uatFeedbackBanner, false);
	});

	it('sets the UAT feedback form URL', () => {
		const res = { locals: {} as { config?: { uatFeedbackUrl?: string } } };

		addLocalsConfiguration(undefined, undefined, 'training')({} as any, res as any, mock.fn());

		assert.strictEqual(
			res.locals.config?.uatFeedbackUrl,
			'https://forms.cloud.microsoft.mcas.ms/Pages/ResponsePage.aspx?id=mN94WIhvq0iTIpmM5VcIja_y9j6xuyxCuEdC228bx2ZUN1NGUVM1STRKRUg2TDZBTUpZNlcwQThBVC4u'
		);
	});
});
