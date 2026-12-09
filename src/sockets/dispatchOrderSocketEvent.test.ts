import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import { ORDER_SOCKET_EVENTS } from './orderSocketEvents';
import {
  CANCELLATION_SOURCE,
  CANCELLED_BY_ACTOR,
} from './orderCancellationSocketMeta';
import {
  dispatchOrderSocketEvent,
  resetOrderSocketIoGetterForTest,
  setOrderSocketIoGetterForTest,
  type OrderRealtimePayload,
} from './dispatchOrderSocketEvent';
import { branchRoomName, customerRoomName } from './socketRooms';

const ORG_ID = 'org-uuid-0000-4000-8000-000000000001';
const BRANCH_ID = 'branch-uuid';
const CUSTOMER_ID = 'customer-uuid';
const ORDER_ID = 'order-uuid';

type Emitted = { room: string; event: string; payload: OrderRealtimePayload };

function createRecordingIo() {
  const emissions: Emitted[] = [];
  const io = {
    to(room: string) {
      return {
        emit(event: string, payload: OrderRealtimePayload) {
          emissions.push({ room, event, payload });
        },
      };
    },
  };
  return { io, emissions };
}

describe('dispatchOrderSocketEvent', () => {
  afterEach(() => {
    resetOrderSocketIoGetterForTest();
  });

  it('emits the same payload to branch and customer rooms', () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);

    const occurredAt = new Date('2026-01-01T12:00:00.000Z');
    dispatchOrderSocketEvent({
      organizationId: ORG_ID,
      orderId: ORDER_ID,
      branchId: BRANCH_ID,
      customerUserId: CUSTOMER_ID,
      event: ORDER_SOCKET_EVENTS.placed,
      occurredAt,
    });

    assert.equal(emissions.length, 2);
    const rooms = emissions.map((e) => e.room).sort();
    assert.deepEqual(rooms, [
      branchRoomName(ORG_ID, BRANCH_ID),
      customerRoomName(ORG_ID, CUSTOMER_ID),
    ].sort());
    for (const entry of emissions) {
      assert.equal(entry.event, ORDER_SOCKET_EVENTS.placed);
      assert.equal(entry.payload.orderId, ORDER_ID);
      assert.equal(entry.payload.organizationId, ORG_ID);
      assert.equal(entry.payload.branchId, BRANCH_ID);
      assert.equal(entry.payload.event, ORDER_SOCKET_EVENTS.placed);
      assert.equal(entry.payload.occurredAt, occurredAt.toISOString());
      assert.equal(entry.payload.eventId, `order:${ORDER_ID}:${ORDER_SOCKET_EVENTS.placed}`);
      assert.equal(entry.payload.orderNumber, undefined);
    }
  });

  it('includes orderNumber on order.placed when provided', () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);

    dispatchOrderSocketEvent({
      organizationId: ORG_ID,
      orderId: ORDER_ID,
      branchId: BRANCH_ID,
      customerUserId: CUSTOMER_ID,
      event: ORDER_SOCKET_EVENTS.placed,
      orderNumber: '  DC-251208-000042  ',
    });

    assert.equal(emissions.length, 2);
    for (const entry of emissions) {
      assert.equal(entry.payload.orderNumber, 'DC-251208-000042');
    }
  });

  it('omits orderNumber on non-placed events even when provided', () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);

    dispatchOrderSocketEvent({
      organizationId: ORG_ID,
      orderId: ORDER_ID,
      branchId: BRANCH_ID,
      customerUserId: CUSTOMER_ID,
      event: ORDER_SOCKET_EVENTS.ready,
      orderNumber: 'DC-251208-000042',
    });

    assert.equal(emissions[0]?.payload.orderNumber, undefined);
  });

  it('includes cancellation metadata on order.cancelled', () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);

    dispatchOrderSocketEvent({
      organizationId: ORG_ID,
      orderId: ORDER_ID,
      branchId: BRANCH_ID,
      customerUserId: CUSTOMER_ID,
      event: ORDER_SOCKET_EVENTS.cancelled,
      orderNumber: 'DC-9',
      cancelledByActor: CANCELLED_BY_ACTOR.customer,
      cancellationSource: CANCELLATION_SOURCE.directCustomerCancel,
    });

    assert.equal(emissions[0]?.payload.orderNumber, 'DC-9');
    assert.equal(emissions[0]?.payload.cancelledByActor, CANCELLED_BY_ACTOR.customer);
    assert.equal(
      emissions[0]?.payload.cancellationSource,
      CANCELLATION_SOURCE.directCustomerCancel,
    );
  });

  it('no-ops when Socket.IO is not initialized', () => {
    setOrderSocketIoGetterForTest(() => null);
    assert.doesNotThrow(() =>
      dispatchOrderSocketEvent({
        organizationId: ORG_ID,
        orderId: ORDER_ID,
        branchId: BRANCH_ID,
        customerUserId: CUSTOMER_ID,
        event: ORDER_SOCKET_EVENTS.ready,
      }),
    );
  });

  it('uses distinct event ids per event type (dedup contract)', () => {
    const { io, emissions } = createRecordingIo();
    setOrderSocketIoGetterForTest(() => io as never);

    dispatchOrderSocketEvent({
      organizationId: ORG_ID,
      orderId: ORDER_ID,
      branchId: BRANCH_ID,
      customerUserId: CUSTOMER_ID,
      event: ORDER_SOCKET_EVENTS.preparing,
    });
    dispatchOrderSocketEvent({
      organizationId: ORG_ID,
      orderId: ORDER_ID,
      branchId: BRANCH_ID,
      customerUserId: CUSTOMER_ID,
      event: ORDER_SOCKET_EVENTS.ready,
    });

    const preparingId = emissions.find((e) => e.payload.event === ORDER_SOCKET_EVENTS.preparing)
      ?.payload.eventId;
    const readyId = emissions.find((e) => e.payload.event === ORDER_SOCKET_EVENTS.ready)?.payload
      .eventId;
    assert.notEqual(preparingId, readyId);
  });
});
