from datetime import date, time, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.tariku.models import Museum, MuseumMember
from apps.visits.models import AdmissionSlot, VisitRequest
from apps.visits.services import ensure_defaults

from .models import Booking, TicketCategory, TicketType

User = get_user_model()


class BookingFlowTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user("booking-owner", password="Test!2026")
        self.museum = Museum.objects.create(owner=self.owner, display_name="Musée Réservation")
        MuseumMember.objects.create(
            museum=self.museum, user=self.owner, role=MuseumMember.Role.OWNER
        )
        self.policy = ensure_defaults(self.museum)
        self.policy.ticketing_enabled = True
        self.policy.appointment_enabled = True
        self.policy.group_requests_enabled = True
        self.policy.save()
        self.category = TicketCategory.objects.create(
            museum=self.museum, code="ADULT", name="Adulte"
        )
        self.ticket_type = TicketType.objects.create(
            museum=self.museum,
            category=self.category,
            code="ADULT",
            name="Billet adulte",
            base_price="12.00",
            max_per_booking=10,
        )
        self.slot = AdmissionSlot.objects.create(
            museum=self.museum,
            date=date.today() + timedelta(days=1),
            start_time=time(10, 0),
            end_time=time(11, 0),
            capacity=2,
        )
        self.client = APIClient()

    def test_ticket_booking_payment_and_single_checkin(self):
        response = self.client.post(
            f"/api/v1/tariku/public/museums/{self.museum.slug}/bookings/",
            {
                "mode": "TICKET",
                "slot_id": str(self.slot.id),
                "items": [{"ticket_type_id": str(self.ticket_type.id), "quantity": 2}],
                "customer_name": "Camille",
                "customer_email": "camille@example.com",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["booking"]["status"], "PENDING_PAYMENT")
        self.assertTrue(response.data["payment_required"])
        self.assertEqual(len(response.data["booking"]["items"][0]["tickets"]), 2)
        reference = response.data["booking"]["reference"]
        token = response.data["access_token"]
        ticket_code = response.data["booking"]["items"][0]["tickets"][0]["code"]

        public = self.client.get(
            f"/api/v1/tariku/public/bookings/{reference}/?token={token}"
        )
        self.assertEqual(public.status_code, 200, public.data)

        self.client.force_authenticate(self.owner)
        booking = Booking.objects.get(reference=reference)
        paid = self.client.post(
            f"/api/v1/tariku/bookings/{booking.id}/mark-paid/", {}, format="json"
        )
        self.assertEqual(paid.status_code, 200, paid.data)
        self.assertEqual(paid.data["status"], "CONFIRMED")

        first = self.client.post(
            "/api/v1/tariku/check-in/validate/",
            {"museum": str(self.museum.id), "code": ticket_code},
            format="json",
        )
        self.assertEqual(first.status_code, 200, first.data)
        second = self.client.post(
            "/api/v1/tariku/check-in/validate/",
            {"museum": str(self.museum.id), "code": ticket_code},
            format="json",
        )
        self.assertEqual(second.status_code, 409, second.data)

    def test_capacity_cannot_be_exceeded(self):
        response = self.client.post(
            f"/api/v1/tariku/public/museums/{self.museum.slug}/bookings/",
            {
                "mode": "TICKET",
                "slot_id": str(self.slot.id),
                "items": [{"ticket_type_id": str(self.ticket_type.id), "quantity": 3}],
                "customer_name": "Groupe",
                "customer_email": "groupe@example.com",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(response.data["code"], "slot_full")
        self.assertFalse(Booking.objects.exists())

    def test_visit_request_is_not_a_confirmed_booking(self):
        response = self.client.post(
            f"/api/v1/tariku/public/museums/{self.museum.slug}/visit-requests/",
            {
                "kind": "APPOINTMENT",
                "contact_name": "École",
                "email": "ecole@example.com",
                "participants_count": 12,
                "preferred_date": (date.today() + timedelta(days=3)).isoformat(),
                "preferred_start_time": "10:00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        visit_request = VisitRequest.objects.get(reference=response.data["reference"])
        self.assertEqual(visit_request.status, VisitRequest.Status.PENDING)
        self.assertFalse(Booking.objects.exists())

        self.client.force_authenticate(self.owner)
        approved = self.client.post(
            f"/api/v1/tariku/visit-requests/{visit_request.id}/approve/",
            {"note": "OK"},
            format="json",
        )
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertEqual(approved.data["status"], "APPROVED")

        converted = self.client.post(
            f"/api/v1/tariku/visit-requests/{visit_request.id}/convert-to-booking/",
            {},
            format="json",
        )
        self.assertEqual(converted.status_code, 200, converted.data)
        self.assertEqual(str(converted.data["visit_request"]), str(visit_request.id))
        self.assertEqual(Booking.objects.count(), 1)

    def test_other_museum_cannot_read_bookings(self):
        other = User.objects.create_user("other-owner", password="Test!2026")
        other_museum = Museum.objects.create(owner=other, display_name="Autre musée")
        MuseumMember.objects.create(
            museum=other_museum, user=other, role=MuseumMember.Role.OWNER
        )
        booking = Booking.objects.create(
            museum=self.museum,
            customer_name="Client",
            customer_email="client@example.com",
            status=Booking.Status.CONFIRMED,
        )
        self.client.force_authenticate(other)
        response = self.client.get(f"/api/v1/tariku/bookings/{booking.id}/")
        self.assertEqual(response.status_code, 404)
