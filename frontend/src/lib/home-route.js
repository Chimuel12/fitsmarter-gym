// The app's main screen. FitSmarter opens on Start (what to train next); its /home is the Streak
// tab. openGym's is Home.
import { STANDALONE } from './demo.js'

export const HOME = STANDALONE ? '/start' : '/home'
