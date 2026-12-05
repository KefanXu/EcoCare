import { emptyIntake, type PersonalIntake } from '../server/src/research/model';

export function syntheticIntake(ai = true): PersonalIntake {
  const intake = emptyIntake('patient'); intake.consentToStore = true; intake.consentToAI = ai;
  intake.factors = [
    { id: 'friend', label: 'Friend', category: 'people', description: 'Helps with meals' },
    { id: 'meals', label: 'Meals', category: 'routines', description: 'Meal planning' },
    { id: 'transport', label: 'Transport', category: 'services', description: 'Bus to clinic' },
  ];
  intake.connections = [{ id: 'meal-help', source: 'friend', target: 'meals', description: 'Helps plan meals' }];
  intake.events = intake.events.map((e, i) => ({ ...e, title: i ? 'New bus route' : 'Work hours changed', description: i ? 'A bus route opened nearby' : 'Work hours changed for the household', timing: i ? 'Next month' : 'Last year', status: i ? 'upcoming' : 'settled', decision: i ? 'Deciding which bus to take' : 'I changed when I planned meals' })) as PersonalIntake['events'];
  intake.events[0].impacts = [{ factorId: 'meals', direction: 'easier', availability: 'same', note: 'More time for planning' }];
  intake.events[1].absentBeforeIds = ['transport'];
  intake.events[1].impacts = [{ factorId: 'transport', direction: 'easier', availability: 'new', note: 'Expected easier access' }];
  return intake;
}
