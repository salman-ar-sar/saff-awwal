// Loaded by index.js before the router. The phone can start the app without any screen, only to run this.
import { defineTopUp } from '@/alerts/top-up';
import { openAppStore } from '@/data/app';

import { reminders } from './reminders-phone';

defineTopUp(() => reminders.topUp(openAppStore));
