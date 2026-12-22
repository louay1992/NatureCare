"""Only the product screen's controls signal that the catalogue is ready."""
import unittest
from android_catalogue_5200 import CATALOGUE_SHOWN


class CatalogueEntryTest(unittest.TestCase):
    def test_home_offers_do_not_end_the_wait_for_products(self):
        for control in ("home-see-all-offers", "home-see-all-new", "products-home-skeleton", "products-band"):
            self.assertIsNone(CATALOGUE_SHOWN.match(control), control)
        for control in ("see-all", "see-all-offers", "category-1c20ee1b-9137-4565-933c-77711e6bc9be"):
            self.assertIsNotNone(CATALOGUE_SHOWN.match(control), control)
