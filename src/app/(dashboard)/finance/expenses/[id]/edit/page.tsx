import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { getExpense } from "@/lib/finance/queries";
import { listSupplierOptions } from "@/lib/purchasing/queries";
import { formatDate } from "@/lib/tax/periods";

import { updateExpenseAction } from "../../../actions";
import { ExpenseForm, type ExpenseFormValues } from "../../expense-form";

export const metadata: Metadata = {
  title: "Edit expense",
};

async function EditExpense({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("expenses.update");

  const { id } = await params;
  const [expense, suppliers] = await Promise.all([
    getExpense(id),
    listSupplierOptions(),
  ]);

  if (expense === null) {
    notFound();
  }

  const values: ExpenseFormValues = {
    category: expense.category,
    expenseDate: formatDate(expense.expenseDate),
    payee: expense.payee,
    amount: expense.amount.toFixed(2),
    method: expense.method,
    referenceNumber: expense.referenceNumber ?? "",
    description: expense.description ?? "",
    supplierId: expense.supplierId ?? "",
  };

  // Bound on the server, so the form cannot be re-pointed at another expense.
  const action = updateExpenseAction.bind(null, expense.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/finance/expenses"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Expenses
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Edit expense</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <span className="font-mono text-sm">{expense.expenseNumber}</span>
          </CardTitle>
          <CardDescription>
            Recorded by {expense.createdBy?.name ?? "—"}. The change is written
            to the audit log with what it was before.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ExpenseForm
            action={action}
            values={values}
            suppliers={suppliers.map((supplier) => ({
              id: supplier.id,
              companyName: supplier.companyName,
            }))}
            submitLabel="Save changes"
            cancelHref="/finance/expenses"
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditExpensePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <EditExpense params={params} />
    </Suspense>
  );
}
