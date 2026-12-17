/** The how-to of the intro: phone sideways, the left thumb walks, the right one takes the photo. */
import { padHowto } from '/js/common/howto/index.js';

export const HOWTO = padHowto({
  right: 'button',
  steer: 'snapshot.howto.walk',
  press: 'snapshot.howto.shoot',
  second: true,
  color: 0xff4057,
});
