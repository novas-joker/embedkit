import { useEffect, useState } from 'react';
import {
  AccentButton,
  Button,
  Modal,
  PageHeader,
  StatusText,
  formatRelativeDate,
} from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type { PaymentItem, PlanDefinition } from '../types';

export function BillingPage() {
  const { notify } = useAppStore();
  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const [currentPlan, setCurrentPlan] = useState<PlanDefinition | null>(null);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [checkoutOrder, setCheckoutOrder] = useState<{
    order_id: string;
    amount: number;
    plan: PlanDefinition;
    key_id: string;
  } | null>(null);
  const [processing, setProcessing] = useState(false);

  async function load() {
    try {
      const [pl, sub, pay] = await Promise.all([
        apiRequest<{ items: PlanDefinition[] }>('/billing/plans'),
        apiRequest<{ plan: PlanDefinition; usage: Record<string, number> }>('/billing/subscription'),
        apiRequest<{ items: PaymentItem[] }>('/billing/payments'),
      ]);
      setPlans(pl.items);
      setCurrentPlan(sub.plan);
      setUsage(sub.usage);
      setPayments(pay.items);
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function selectPlan(planId: PlanDefinition['id']) {
    try {
      const res = await apiRequest<{
        order_id: string;
        amount: number;
        plan: PlanDefinition;
        key_id: string;
      }>('/billing/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': `plan_${planId}_${Date.now()}` },
        body: JSON.stringify({ plan_id: planId }),
      });
      if (res.amount === 0) {
        notify('Switched to Starter plan.', 'success');
        await load();
        return;
      }
      setCheckoutOrder(res);
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  async function confirmRazorpayPayment() {
    if (!checkoutOrder) return;
    setProcessing(true);
    try {
      const sim = await apiRequest<{
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }>(`/billing/orders/${checkoutOrder.order_id}/simulate-checkout`, { method: 'POST' });

      await apiRequest('/billing/verify-payment', {
        method: 'POST',
        body: JSON.stringify(sim),
      });
      setCheckoutOrder(null);
      await load();
      notify(`Payment verified. Subscription activated for ${checkoutOrder.plan.name}.`, 'success');
    } catch (err: any) {
      notify(err.message || 'Payment verification failed.', 'danger');
    } finally {
      setProcessing(false);
    }
  }

  async function handleRefund(paymentId: string) {
    try {
      await apiRequest('/billing/refunds', {
        method: 'POST',
        body: JSON.stringify({ payment_id: paymentId }),
      });
      await load();
      notify('Refund recorded.', 'success');
    } catch (err: any) {
      notify(err.message, 'danger');
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Billing & subscription"
        description="Razorpay test-mode orders, backend HMAC signature verification, invoices, and refunds."
      />

      {/* Usage Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E5E7EB] rounded-[6px] divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB] bg-white">
        {[
          { label: 'Current plan', value: currentPlan?.name || '—', sub: 'Active subscription' },
          { label: 'Sessions used', value: `${usage.sessions_used ?? 0} / ${currentPlan?.sessions_limit ?? 0}`, sub: 'Monthly quota' },
          { label: 'Projects', value: `${usage.projects_used ?? 0} / ${currentPlan?.projects_limit ?? 0}`, sub: 'Active workspaces' },
          { label: 'Team members', value: `${usage.team_members_used ?? 0} / ${currentPlan?.team_members_limit ?? 0}`, sub: 'Seats used' },
        ].map((item) => (
          <div key={item.label} className="p-5">
            <p className="text-[12px] text-[#6B7280]">{item.label}</p>
            <p className="mt-2 text-[22px] font-semibold tabular-nums text-[#111827] leading-none">{item.value}</p>
            <p className="mt-2 text-[11px] text-[#6B7280]">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {plans.map((plan) => {
          const isCurrent = currentPlan?.id === plan.id;
          return (
            <div
              key={plan.id}
              className={`p-6 border rounded-[6px] flex flex-col justify-between bg-white ${
                isCurrent ? 'border-[#2563EB]' : 'border-[#E5E7EB]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-[16px] font-semibold text-[#111827]">{plan.name}</h2>
                  {isCurrent && <span className="text-[11px] font-medium text-[#2563EB]">Current plan</span>}
                </div>
                <p className="mt-1 text-[12px] text-[#6B7280]">{plan.tagline}</p>
                <p className="mt-5 text-[28px] font-semibold tabular-nums text-[#111827]">
                  ₹{plan.monthly_price_inr.toLocaleString('en-IN')}
                  <span className="text-[13px] font-normal text-[#6B7280]"> / month</span>
                </p>
                <ul className="mt-5 space-y-2.5 text-[12px] text-[#111827] border-t border-[#E5E7EB] pt-4">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <span className="text-[#15803D] shrink-0">—</span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6">
                {isCurrent ? (
                  <Button disabled className="w-full">Active</Button>
                ) : (
                  <AccentButton onClick={() => selectPlan(plan.id)} className="w-full">
                    {plan.monthly_price_inr === 0 ? 'Switch to Starter' : `Upgrade to ${plan.name}`}
                  </AccentButton>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Payment History */}
      <div className="space-y-3">
        <h2 className="text-[14px] font-semibold text-[#111827]">Payment history &amp; invoices</h2>
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-x-auto bg-white">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#F7F8FA] border-b border-[#E5E7EB] text-[12px] text-[#6B7280]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Invoice</th>
                <th className="py-2.5 px-4 font-medium">Order ID</th>
                <th className="py-2.5 px-4 font-medium">Plan</th>
                <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Date</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {payments.length === 0 ? (
                <tr><td colSpan={7} className="py-6 text-center text-[#6B7280]">No payments recorded yet.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 px-4 font-mono text-[12px] text-[#111827]">{p.invoice_number}</td>
                    <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7280]">{p.provider_order_id}</td>
                    <td className="py-2.5 px-4 capitalize">{p.plan_id}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      ₹{(p.amount / 100).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4"><StatusText status={p.status} /></td>
                    <td className="py-2.5 px-4 text-right text-[12px] text-[#6B7280]">{formatRelativeDate(p.created_at)}</td>
                    <td className="py-2.5 px-4 text-right">
                      {p.status === 'captured' && p.amount > 0 && (
                        <button
                          onClick={() => handleRefund(p.id)}
                          className="text-[12px] text-[#DC2626] hover:underline cursor-pointer"
                        >
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Razorpay Test-Mode Checkout Modal */}
      <Modal
        open={Boolean(checkoutOrder)}
        title="Razorpay Checkout (Test Mode)"
        onClose={() => setCheckoutOrder(null)}
        widthClass="max-w-md"
      >
        {checkoutOrder && (
          <div className="space-y-5 text-[13px]">
            <div className="p-4 bg-[#F7F8FA] border border-[#E5E7EB] rounded-[6px] space-y-1.5">
              <p className="text-[12px] text-[#6B7280]">EmbedKit Subscription</p>
              <p className="text-[18px] font-semibold text-[#111827]">
                {checkoutOrder.plan.name} Plan — ₹{(checkoutOrder.amount / 100).toLocaleString('en-IN')}
              </p>
              <p className="font-mono text-[11px] text-[#6B7280]">Order: {checkoutOrder.order_id}</p>
            </div>
            <p className="text-[12px] text-[#6B7280] leading-relaxed">
              This test-mode checkout computes an HMAC-SHA256 signature verified exclusively on the backend before activating subscription entitlements.
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={() => setCheckoutOrder(null)}>Cancel</Button>
              <AccentButton onClick={confirmRazorpayPayment} disabled={processing}>
                {processing ? 'Verifying signature...' : 'Authorize test payment'}
              </AccentButton>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
