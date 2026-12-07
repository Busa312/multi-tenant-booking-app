import type { Appointment } from "@booking/shared-types";

/**
 * The customer's name as the bookings views show it. R680: a booking over two
 * years old keeps no customer details, so it says that instead of nothing.
 */
export function customerName(appointment: Pick<Appointment, "userName" | "anonymized">, t: (key: string) => string): string {
  return appointment.anonymized ? t("bookings.customerRemoved") : appointment.userName;
}
