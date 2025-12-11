
// ========================================
// 1. STUDY AREA DEFINITION
// ========================================
// First, let's draw a rectangle around Greater Tunis so we know where to look
var grandTunis = ee.Geometry.Rectangle([9.90, 36.68, 10.40, 36.92]);
Map.centerObject(grandTunis, 11);

// ========================================
// 2. DISTRICT BOUNDARIES
// ========================================
// Now we'll map out our 10 districts. Each one has its own boundaries and population.
var quartiers = ee.FeatureCollection([
  // Tunis Governorate - the coastal districts where most people live
  ee.Feature(
    ee.Geometry.Polygon([[[10.31, 36.87], [10.35, 36.87], [10.35, 36.90], [10.31, 36.90], [10.31, 36.87]]]), 
    {nom: 'La Marsa', gouvernorat: 'Tunis', population: 92987}
  ),
  ee.Feature(
    ee.Geometry.Polygon([[[10.13, 36.80], [10.16, 36.80], [10.16, 36.83], [10.13, 36.83], [10.13, 36.80]]]), 
    {nom: 'Le Bardo', gouvernorat: 'Tunis', population: 73700}
  ),
  ee.Feature(
    ee.Geometry.Polygon([[[10.16, 36.79], [10.19, 36.79], [10.19, 36.81], [10.16, 36.81], [10.16, 36.79]]]), 
    {nom: 'Tunis Médina', gouvernorat: 'Tunis', population: 114394}
  ),
  ee.Feature(
    ee.Geometry.Polygon([[[10.10, 36.71], [10.14, 36.71], [10.14, 36.74], [10.10, 36.74], [10.10, 36.71]]]), 
    {nom: 'Sidi Hssine', gouvernorat: 'Tunis', population: 89429}
  ),
  
  // Ariana Governorate - northern suburbs where lots of families live
  ee.Feature(
    ee.Geometry.Polygon([[[10.18, 36.85], [10.22, 36.85], [10.22, 36.88], [10.18, 36.88], [10.18, 36.85]]]), 
    {nom: 'Ariana Centre', gouvernorat: 'Ariana', population: 97687}
  ),
  ee.Feature(
    ee.Geometry.Polygon([[[10.14, 36.82], [10.17, 36.82], [10.17, 36.85], [10.14, 36.85], [10.14, 36.82]]]), 
    {nom: 'Ettadhamen', gouvernorat: 'Ariana', population: 142953}
  ),
  
  // Ben Arous Governorate - southern part with factories and neighborhoods
  ee.Feature(
    ee.Geometry.Polygon([[[10.21, 36.74], [10.25, 36.74], [10.25, 36.77], [10.21, 36.77], [10.21, 36.74]]]), 
    {nom: 'Ben Arous Centre', gouvernorat: 'Ben Arous', population: 88322}
  ),
  ee.Feature(
    ee.Geometry.Polygon([[[10.16, 36.70], [10.20, 36.70], [10.20, 36.73], [10.16, 36.73], [10.16, 36.70]]]), 
    {nom: 'Fouchana', gouvernorat: 'Ben Arous', population: 42764}
  ),
  
  // Manouba Governorate - western areas with more farms and open spaces
  ee.Feature(
    ee.Geometry.Polygon([[[10.08, 36.80], [10.12, 36.80], [10.12, 36.83], [10.08, 36.83], [10.08, 36.80]]]), 
    {nom: 'Manouba Centre', gouvernorat: 'Manouba', population: 51320}
  ),
  ee.Feature(
    ee.Geometry.Polygon([[[9.95, 36.82], [10.00, 36.82], [10.00, 36.86], [9.95, 36.86], [9.95, 36.82]]]), 
    {nom: 'Tébourba', gouvernorat: 'Manouba', population: 34031}
  )
]);

// Let's see what we're working with - show all districts on the map in blue
Map.addLayer(quartiers, {color: 'blue'}, 'Grand Tunis - 10 Districts');

// ========================================
// 3. VEGETATION INDEX CALCULATION
// ========================================
// Here's where we calculate how green an area is using a formula called NDVI.
// It compares near-infrared light (which plants reflect) to red light (which they absorb).
function calculateNDVI(image) {
  var ndvi = image.normalizedDifference(['B8', 'B4']).rename('NDVI');
  return image.addBands(ndvi);
}

// ========================================
// 4. TIME SERIES ANALYSIS (2020-2024)
// ========================================
// We'll look at 5 years of data to see how green spaces have changed over time.
var years = [2020, 2021, 2022, 2023, 2024];

// This function grabs all the satellite images for one specific year
function getYearNDVI(year) {
  var startDate = ee.Date.fromYMD(year, 1, 1);
  var endDate = ee.Date.fromYMD(year, 12, 31);
  
  // Get satellite images from Sentinel-2, but skip the cloudy ones (clouds hide the ground!)
  var sentinel = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(grandTunis)
    .filterDate(startDate, endDate)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20));
  
  print('Year ' + year + ' - Available images:', sentinel.size());
  
  // Calculate NDVI for all images, then take the median (middle value) to get a typical view
  var sentinelWithNDVI = sentinel.map(calculateNDVI);
  var ndviMedian = sentinelWithNDVI.select('NDVI').median().clip(grandTunis);
  
  return ndviMedian.set('year', year);
}

// Process each year one by one to build our complete picture
var ndviImages = years.map(function(year) {
  return getYearNDVI(year);
});

// Pull out each year separately so we can export them as individual files
var ndvi2020 = ee.Image(ndviImages[0]);
var ndvi2021 = ee.Image(ndviImages[1]);
var ndvi2022 = ee.Image(ndviImages[2]);
var ndvi2023 = ee.Image(ndviImages[3]);
var ndvi2024 = ee.Image(ndviImages[4]);

// Show the latest year (2024) with a color gradient: red = less green, dark green = very green
var ndviVis = {
  min: 0,
  max: 0.8,
  palette: ['red', 'orange', 'yellow', 'lightgreen', 'green', 'darkgreen']
};
Map.addLayer(ndvi2024, ndviVis, 'NDVI 2024');

// ========================================
// 5. DISTRICT-LEVEL STATISTICS
// ========================================
// For each district, let's calculate some numbers: average greenness, lowest, highest, etc.
function calculateDistrictStats(year, ndviImage) {
  var yearStr = ee.String(ee.Number(year).format('%d'));
  
  var stats = quartiers.map(function(feature) {
    // Calculate the average, minimum, and maximum NDVI for this specific district
    var ndviStats = ndviImage.reduceRegion({
      reducer: ee.Reducer.mean()
        .combine({reducer2: ee.Reducer.min(), sharedInputs: true})
        .combine({reducer2: ee.Reducer.max(), sharedInputs: true})
        .combine({reducer2: ee.Reducer.stdDev(), sharedInputs: true}),
      geometry: feature.geometry(),
      scale: 10,  // Using 10-meter resolution 
      maxPixels: 1e9
    });
    
    return feature
      .set('year', year)
      .set('ndvi_mean', ndviStats.get('NDVI_mean'))
      .set('ndvi_min', ndviStats.get('NDVI_min'))
      .set('ndvi_max', ndviStats.get('NDVI_max'))
      .set('ndvi_stdDev', ndviStats.get('NDVI_stdDev'));
  });
  
  return stats;
}


// Print confirmation
print('=== Processing complete! ===');
print('Now go to Tasks tab and run the 5 export tasks (2020-2024).');

// ========================================
// 6. DATA EXPORT TO GOOGLE DRIVE
// ========================================

// Export 2024 - the most recent data
Export.table.toDrive({
  collection: calculateDistrictStats(2024, ndvi2024),
  description: 'Tunis_NDVI_2024',
  fileFormat: 'GeoJSON',
  folder: 'GEE_Tunis_Green_Index'
});

// Export 2023
Export.table.toDrive({
  collection: calculateDistrictStats(2023, ndvi2023),
  description: 'Tunis_NDVI_2023',
  fileFormat: 'GeoJSON',
  folder: 'GEE_Tunis_Green_Index'
});

// Export 2022
Export.table.toDrive({
  collection: calculateDistrictStats(2022, ndvi2022),
  description: 'Tunis_NDVI_2022',
  fileFormat: 'GeoJSON',
  folder: 'GEE_Tunis_Green_Index'
});

// Export 2021
Export.table.toDrive({
  collection: calculateDistrictStats(2021, ndvi2021),
  description: 'Tunis_NDVI_2021',
  fileFormat: 'GeoJSON',
  folder: 'GEE_Tunis_Green_Index'
});

// Export 2020
Export.table.toDrive({
  collection: calculateDistrictStats(2020, ndvi2020),
  description: 'Tunis_NDVI_2020',
  fileFormat: 'GeoJSON',
  folder: 'GEE_Tunis_Green_Index'
});

