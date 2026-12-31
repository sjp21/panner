import type { ChooseForAnInput } from './port'

export const chooseInMax: ChooseForAnInput = (place, property, choice) => {
  new LiveAPI(() => undefined, `this_device audio_inputs ${place}`).set(property, choice)
}
