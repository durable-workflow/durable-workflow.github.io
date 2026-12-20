// Extracted from docs/features/sagas.md. Edit the guide, then run
// node scripts/check-typescript-snippets.js --write.
import { defineActivity, defineWorkflow } from '@durable-workflow/sdk/workflow';

const reserveFlight = defineActivity<[tripId: string], string>('trip.reserve-flight');
const cancelFlight = defineActivity<[flightId: string], string>('trip.cancel-flight');
const reserveHotel = defineActivity<[tripId: string], string>('trip.reserve-hotel');
const cancelHotel = defineActivity<[hotelId: string], string>('trip.cancel-hotel');
const charge = defineActivity<[tripId: string], string>('trip.charge');

export const bookTrip = defineWorkflow('trip.book', async (ctx, tripId: string) => {
  const compensations: Array<() => PromiseLike<unknown>> = [];
  try {
    const flight = await ctx.activity(reserveFlight, tripId);
    compensations.push(() => ctx.activity(cancelFlight, flight));

    const hotel = await ctx.activity(reserveHotel, tripId);
    compensations.push(() => ctx.activity(cancelHotel, hotel));

    await ctx.activity(charge, tripId);
    return 'booked';
  } catch (error) {
    for (const compensate of compensations.reverse()) {
      await compensate();
    }
    throw error;
  }
});
