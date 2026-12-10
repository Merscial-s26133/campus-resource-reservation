// Resource details and booking rules (FR-14, FR-15).
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Field, Input, Notice, Select, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/apiClient';
import type { ResourceDetail } from '../../lib/types';
import { useCategories, type ResourceInput } from '../queries';

const schema = z
  .object({
    categoryId: z.string().min(1, 'Choose a category'),
    name: z.string().trim().min(2, 'At least 2 characters').max(100),
    description: z.string().trim().max(2000),
    location: z.string().trim().min(1, 'Required').max(200),
    capacity: z.coerce.number<number>().int().min(1, 'At least 1'),
    approvalMode: z.enum(['auto', 'manual']),
    slotMinutes: z.enum(['15', '30', '60']),
    minDurationMinutes: z.coerce.number<number>().int().min(1),
    maxDurationMinutes: z.coerce.number<number>().int().min(1),
    maxAdvanceDays: z.coerce.number<number>().int().min(1).max(365),
  })
  .refine((v) => v.maxDurationMinutes >= v.minDurationMinutes, {
    message: 'Must be at least the minimum duration',
    path: ['maxDurationMinutes'],
  })
  .refine((v) => v.minDurationMinutes % Number(v.slotMinutes) === 0 && v.maxDurationMinutes % Number(v.slotMinutes) === 0, {
    message: 'Durations must be multiples of the slot length',
    path: ['minDurationMinutes'],
  });

type Values = z.infer<typeof schema>;

export function ResourceForm({
  resource,
  submitLabel,
  onSubmit,
}: {
  resource?: ResourceDetail;
  submitLabel: string;
  onSubmit: (values: ResourceInput) => Promise<unknown>;
}) {
  const categories = useCategories();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      categoryId: resource?.categoryId ?? '',
      name: resource?.name ?? '',
      description: resource?.description ?? '',
      location: resource?.location ?? '',
      capacity: resource?.capacity ?? 4,
      approvalMode: resource?.approvalMode ?? 'auto',
      slotMinutes: String(resource?.slotMinutes ?? 30) as Values['slotMinutes'],
      minDurationMinutes: resource?.minDurationMinutes ?? 30,
      maxDurationMinutes: resource?.maxDurationMinutes ?? 120,
      maxAdvanceDays: resource?.maxAdvanceDays ?? 30,
    },
  });
  const { errors, isSubmitting, isSubmitSuccessful } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    try {
      await onSubmit({ ...values, slotMinutes: Number(values.slotMinutes) as 15 | 30 | 60 });
      form.reset(values);
    } catch (e) {
      form.setError('root', { message: errorMessage(e) });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-5 md:grid-cols-2">
      <Field label="Name" error={errors.name?.message}>
        {(p) => <Input {...p} {...form.register('name')} />}
      </Field>
      <Field label="Category" error={errors.categoryId?.message}>
        {(p) => (
          <Select {...p} {...form.register('categoryId')}>
            <option value="">Choose…</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="md:col-span-2">
        <Field label="Description" error={errors.description?.message}>
          {(p) => <Textarea {...p} {...form.register('description')} />}
        </Field>
      </div>
      <Field label="Location" error={errors.location?.message}>
        {(p) => <Input {...p} {...form.register('location')} />}
      </Field>
      <Field label="Capacity (people)" error={errors.capacity?.message}>
        {(p) => <Input {...p} type="number" min={1} {...form.register('capacity')} />}
      </Field>

      <fieldset className="grid gap-5 border-t border-dashed border-rule pt-5 md:col-span-2 md:grid-cols-3">
        <legend className="eyebrow pr-2">Booking rules</legend>
        <Field label="Approval" hint="Manual: a manager approves every request.">
          {(p) => (
            <Select {...p} {...form.register('approvalMode')}>
              <option value="auto">Automatic</option>
              <option value="manual">Manual approval</option>
            </Select>
          )}
        </Field>
        <Field label="Slot length">
          {(p) => (
            <Select {...p} {...form.register('slotMinutes')}>
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={60}>60 min</option>
            </Select>
          )}
        </Field>
        <Field label="Book up to (days ahead)" error={errors.maxAdvanceDays?.message}>
          {(p) => <Input {...p} type="number" min={1} max={365} {...form.register('maxAdvanceDays')} />}
        </Field>
        <Field label="Minimum duration (min)" error={errors.minDurationMinutes?.message}>
          {(p) => <Input {...p} type="number" min={1} {...form.register('minDurationMinutes')} />}
        </Field>
        <Field label="Maximum duration (min)" error={errors.maxDurationMinutes?.message}>
          {(p) => <Input {...p} type="number" min={1} {...form.register('maxDurationMinutes')} />}
        </Field>
      </fieldset>

      <div className="flex flex-col gap-3 md:col-span-2">
        {errors.root && <Notice tone="error">{errors.root.message}</Notice>}
        {isSubmitSuccessful && !errors.root && resource && <Notice tone="success">Saved.</Notice>}
        <Button type="submit" busy={isSubmitting} className="self-start">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
