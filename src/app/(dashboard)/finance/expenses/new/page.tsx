import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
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
import { listSupplierOptions } from "@/lib/purchasing/queries";
import { formatDate, manilaDate } from "@/lib/tax/periods";

import { createExpenseAction } from "../../actions";
import { ExpenseForm, type ExpenseFormValues } from "../expense-form";

export const metadata: Metadata = {
  title: "Record expense",
};

async function NewExpense() {
  await requirePermission("expenses.create");

  // "Today" is a request-time answer — Cache Components rejects a clock read
  // during a prerender.
  await connection();

  const suppliers = await listSupplierOptions();

  const values: ExpenseFormValues = {
    category: "OTHER",
    expenseDate: formatDate(manilaDate(new Date())),
    payee: "",
    amount: "",
    method: "CASH",
    referenceNumber: "",
    description: "",
    supplierId: "",
  };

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
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Record expense
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Expense details</CardTitle>
          <CardDescription>
            Numbered when saved. Expenses are never deleted — a correction is an
            edit, and the audit record keeps what changed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ExpenseForm
            action={createExpenseAction}
            values={values}
            suppliers={suppliers.map((supplier) => ({
              id: supplier.id,
              companyName: supplier.companyName,
            }))}
            submitLabel="Record expense"
            cancelHref="/finance/expenses"
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewExpensePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewExpense />
    </Suspense>
  );
}
