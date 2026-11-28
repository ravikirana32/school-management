ALTER TABLE "LibraryReservation"
ADD CONSTRAINT "LibraryReservation_bookId_fkey"
FOREIGN KEY ("bookId") REFERENCES "LibraryBook"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
