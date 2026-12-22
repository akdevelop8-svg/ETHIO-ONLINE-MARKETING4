import { NotificationService } from '../src/services/notifications/notificationService';
import { NotificationRepository } from '../src/services/persistence/repository';
import { InMemoryPersistenceAdapter } from '../src/services/persistence/persistenceAdapter';
import { User } from '../src/types';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error('[PHASE 16 ASSERTION FAILED] ' + message);
}

function actor(id: string, role: 'BUYER' | 'SELLER' | 'ADMIN', authRole: 'user' | 'admin'): User {
  return {
    id,
    username: id,
    email: id + '@example.test',
    fullName: id,
    role,
    authRole,
    isActive: true,
    isVerified: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  } as User;
}

async function runPhase16NotificationSuite(): Promise<void> {
  console.log('==============================================================');
  console.log(' EOM PHASE 16 — PRIVATE INBOX, BROADCAST & REMINDER QA');
  console.log('==============================================================');

  const adapter = new InMemoryPersistenceAdapter();
  const repository = new NotificationRepository(adapter);
  const notifications = new NotificationService(repository);

  const seller = actor('phase16-seller', 'SELLER', 'user');
  const buyer = actor('phase16-buyer', 'BUYER', 'user');
  const adminOne = actor('phase16-admin-one', 'ADMIN', 'admin');
  const adminTwo = actor('phase16-admin-two', 'ADMIN', 'admin');
  const stranger = actor('phase16-stranger', 'BUYER', 'user');

  const privateMessage = notifications.dispatch({
    targetUserId: seller.id,
    type: 'LISTING_APPROVED',
    title: 'Your listing was approved',
    message: 'Your submitted listing is now visible in the marketplace.',
    referenceId: 'listing-phase16',
    referenceType: 'listing'
  });

  assert(
    notifications.getNotificationsForUser(seller).some((item) => item.id === privateMessage.id),
    'The intended seller receives their own listing decision.'
  );
  assert(
    !notifications.getNotificationsForUser(buyer).some((item) => item.id === privateMessage.id),
    'A different customer cannot see the seller private notification.'
  );
  assert(
    !notifications.getNotificationsForUser(stranger).some((item) => item.id === privateMessage.id),
    "An unrelated account cannot see another user's private notification."
  );
  assert(
    !notifications.getNotificationsForUser(adminOne).some((item) => item.id === privateMessage.id),
    'A private customer notification is not exposed to administrators by default.'
  );

  const adminEvent = notifications.dispatch({
    targetUserId: 'ADMIN',
    type: 'LISTING_SUBMITTED',
    title: 'New listing pending review',
    message: 'A seller submitted a listing for admin review.',
    referenceId: 'listing-admin-phase16',
    referenceType: 'listing'
  });

  assert(
    notifications.getNotificationsForUser(adminOne).some((item) => item.id === adminEvent.id) &&
    notifications.getNotificationsForUser(adminTwo).some((item) => item.id === adminEvent.id),
    'The admin-group event reaches both authorized admin inboxes.'
  );
  assert(
    !notifications.getNotificationsForUser(buyer).some((item) => item.id === adminEvent.id),
    'Customer accounts cannot see administrator-only activity.'
  );

  notifications.markAsRead(privateMessage.id);
  assert(
    notifications.getNotificationsForUser(seller).find((item) => item.id === privateMessage.id)?.isRead === true,
    'Read state is persisted for the intended recipient.'
  );
  assert(
    notifications.getNotificationsForUser(buyer).every((item) => item.id !== privateMessage.id),
    'Changing a private notification read state does not reveal it to another user.'
  );

  const oldUnread = notifications.dispatch({
    targetUserId: buyer.id,
    type: 'ORDER_STATUS_CHANGED',
    title: 'Order requires your attention',
    message: 'There is an unread order update.',
    referenceId: 'order-phase16',
    referenceType: 'order'
  });
  const stored = repository.findById(oldUnread.id);
  assert(Boolean(stored), 'The test notification is stored.');
  stored!.createdAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  repository.save(stored!);

  const firstReminder = notifications.sendHourlyReminders();
  assert(firstReminder.usersReminded === 1, 'An unread notification older than one hour creates one reminder for that recipient.');
  assert(Boolean(repository.findById(oldUnread.id)?.lastReminderAt), 'The hourly reminder timestamp is stored.');
  const secondReminder = notifications.sendHourlyReminders();
  assert(secondReminder.usersReminded === 0, 'The same unread notification is not reminded twice within the same hour.');

  console.log('✔ Private inbox recipient isolation verified.');
  console.log('✔ Admin broadcast recipient scope verified.');
  console.log('✔ Read-state ownership verified.');
  console.log('✔ Hourly unread reminder cadence verified.');
  console.log('ALL PHASE 16 NOTIFICATION TESTS PASSED.');
}

runPhase16NotificationSuite().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
