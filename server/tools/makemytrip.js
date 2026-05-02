async function searchMakemytripFlights() {
  return { success: false, flights: [], message: 'MakeMyTrip flights not wired (Phase 5)' };
}

async function searchMakemytripHotels() {
  return { success: false, hotels: [], message: 'MakeMyTrip hotels not wired (Phase 5)' };
}

module.exports = { searchMakemytripFlights, searchMakemytripHotels };
