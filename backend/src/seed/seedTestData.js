import dotenv from 'dotenv';

import { connectDatabase } from '../config/db.js';
import { DisasterZone, Warehouse } from '../models/index.js';

dotenv.config();

const warehouseSeedData = [
  { code: 'DEL-NH8-01', name: 'Delhi NH8 Agro Hub', type: 'Dry', location: { type: 'Point', coordinates: [77.1025, 28.5562] }, address: 'Aerocity, New Delhi', totalCapacityMT: 3800, currentStockMT: 2900, safeStockLimitMT: 1200, status: 'Operational' },
  { code: 'DEL-NR-02', name: 'North Delhi FCI Terminal', type: 'FCI', location: { type: 'Point', coordinates: [77.2110, 28.7510] }, address: 'Alipur, Delhi', totalCapacityMT: 4200, currentStockMT: 3300, safeStockLimitMT: 1500, status: 'Operational' },
  { code: 'GGN-SOHNA-03', name: 'Gurugram Cold Chain Park', type: 'Cold', location: { type: 'Point', coordinates: [77.0408, 28.4595] }, address: 'Sohna Road, Gurugram, Haryana', totalCapacityMT: 3000, currentStockMT: 1800, safeStockLimitMT: 900, status: 'Operational' },
  { code: 'NOI-YEX-04', name: 'Noida East Dry Depot', type: 'Dry', location: { type: 'Point', coordinates: [77.3910, 28.5355] }, address: 'Sector 150, Noida, Uttar Pradesh', totalCapacityMT: 2700, currentStockMT: 1650, safeStockLimitMT: 850, status: 'Operational' },

  { code: 'MUM-NAVI-05', name: 'Navi Mumbai Port Warehouse', type: 'FCI', location: { type: 'Point', coordinates: [73.0297, 19.0330] }, address: 'JNPT Corridor, Navi Mumbai, Maharashtra', totalCapacityMT: 5200, currentStockMT: 4100, safeStockLimitMT: 1600, status: 'Operational' },
  { code: 'MUM-THN-06', name: 'Thane Cold Logistics Yard', type: 'Cold', location: { type: 'Point', coordinates: [72.9781, 19.2183] }, address: 'Bhiwandi-Bypass, Thane, Maharashtra', totalCapacityMT: 3500, currentStockMT: 2100, safeStockLimitMT: 1000, status: 'Operational' },
  { code: 'PUN-TALE-07', name: 'Pune Talegaon Dry Hub', type: 'Dry', location: { type: 'Point', coordinates: [73.6830, 18.7350] }, address: 'Talegaon MIDC, Pune, Maharashtra', totalCapacityMT: 3200, currentStockMT: 1950, safeStockLimitMT: 950, status: 'Operational' },
  { code: 'NAS-AGRO-08', name: 'Nashik Agri Consolidation Yard', type: 'Dry', location: { type: 'Point', coordinates: [73.7898, 19.9975] }, address: 'Satpur, Nashik, Maharashtra', totalCapacityMT: 2400, currentStockMT: 1300, safeStockLimitMT: 700, status: 'Operational' },

  { code: 'BLR-PEENYA-09', name: 'Peenya Relief Warehouse', type: 'Dry', location: { type: 'Point', coordinates: [77.5154, 13.0266] }, address: 'Peenya, Bengaluru, Karnataka', totalCapacityMT: 3400, currentStockMT: 2550, safeStockLimitMT: 1100, status: 'Operational' },
  { code: 'BLR-WF-10', name: 'Whitefield Dry Depot', type: 'Dry', location: { type: 'Point', coordinates: [77.7519, 12.9698] }, address: 'Whitefield, Bengaluru, Karnataka', totalCapacityMT: 2800, currentStockMT: 1600, safeStockLimitMT: 900, status: 'Operational' },
  { code: 'BLR-ECITY-11', name: 'Electronic City Cold Hub', type: 'Cold', location: { type: 'Point', coordinates: [77.6436, 12.8399] }, address: 'Electronic City, Bengaluru, Karnataka', totalCapacityMT: 3100, currentStockMT: 2200, safeStockLimitMT: 950, status: 'Operational' },
  { code: 'MYS-LOG-12', name: 'Mysuru Regional FCI Depot', type: 'FCI', location: { type: 'Point', coordinates: [76.6394, 12.2958] }, address: 'Hebbal Industrial Area, Mysuru, Karnataka', totalCapacityMT: 2600, currentStockMT: 1700, safeStockLimitMT: 800, status: 'Operational' },

  { code: 'HYD-SHAM-13', name: 'Hyderabad Shamshabad Hub', type: 'Dry', location: { type: 'Point', coordinates: [78.4020, 17.2403] }, address: 'Shamshabad, Hyderabad, Telangana', totalCapacityMT: 4100, currentStockMT: 2750, safeStockLimitMT: 1200, status: 'Operational' },
  { code: 'HYD-GACH-14', name: 'Gachibowli Cold Store', type: 'Cold', location: { type: 'Point', coordinates: [78.3489, 17.4401] }, address: 'Gachibowli, Hyderabad, Telangana', totalCapacityMT: 2900, currentStockMT: 1900, safeStockLimitMT: 900, status: 'Operational' },
  { code: 'VJW-TRANS-15', name: 'Vijayawada Transit Node', type: 'Dry', location: { type: 'Point', coordinates: [80.6480, 16.5062] }, address: 'Gollapudi, Vijayawada, Andhra Pradesh', totalCapacityMT: 2500, currentStockMT: 1200, safeStockLimitMT: 650, status: 'Operational' },
  { code: 'VIZ-PORT-16', name: 'Vizag Port Grain Yard', type: 'FCI', location: { type: 'Point', coordinates: [83.2185, 17.6868] }, address: 'Visakhapatnam Port, Andhra Pradesh', totalCapacityMT: 3600, currentStockMT: 2800, safeStockLimitMT: 1150, status: 'Operational' },

  { code: 'CHN-AMB-17', name: 'Chennai Ambattur Dry Hub', type: 'Dry', location: { type: 'Point', coordinates: [80.1548, 13.1143] }, address: 'Ambattur, Chennai, Tamil Nadu', totalCapacityMT: 3300, currentStockMT: 2200, safeStockLimitMT: 1000, status: 'Operational' },
  { code: 'CHN-ENN-18', name: 'Ennore Cold Chain Yard', type: 'Cold', location: { type: 'Point', coordinates: [80.3203, 13.2166] }, address: 'Ennore, Chennai, Tamil Nadu', totalCapacityMT: 3000, currentStockMT: 2050, safeStockLimitMT: 950, status: 'Operational' },
  { code: 'CBE-AGRI-19', name: 'Coimbatore Agro Logistics', type: 'Dry', location: { type: 'Point', coordinates: [76.9558, 11.0168] }, address: 'Sulur, Coimbatore, Tamil Nadu', totalCapacityMT: 2100, currentStockMT: 980, safeStockLimitMT: 600, status: 'Operational' },
  { code: 'MAD-FCI-20', name: 'Madurai FCI Reserve Yard', type: 'FCI', location: { type: 'Point', coordinates: [78.1198, 9.9252] }, address: 'Thiruparankundram, Madurai, Tamil Nadu', totalCapacityMT: 2400, currentStockMT: 1450, safeStockLimitMT: 700, status: 'Operational' },

  { code: 'KOL-DNK-21', name: 'Dankuni Freight Warehouse', type: 'Dry', location: { type: 'Point', coordinates: [88.3040, 22.6807] }, address: 'Dankuni, Hooghly, West Bengal', totalCapacityMT: 3900, currentStockMT: 2500, safeStockLimitMT: 1100, status: 'Operational' },
  { code: 'KOL-HWH-22', name: 'Howrah Cold Terminal', type: 'Cold', location: { type: 'Point', coordinates: [88.2636, 22.5958] }, address: 'Shalimar, Howrah, West Bengal', totalCapacityMT: 3100, currentStockMT: 2150, safeStockLimitMT: 900, status: 'Operational' },
  { code: 'SIL-TEA-23', name: 'Siliguri Dry Distribution Yard', type: 'Dry', location: { type: 'Point', coordinates: [88.4337, 26.7271] }, address: 'Matigara, Siliguri, West Bengal', totalCapacityMT: 2300, currentStockMT: 1300, safeStockLimitMT: 650, status: 'Operational' },
  { code: 'GHY-BRHM-24', name: 'Guwahati Brahmaputra Hub', type: 'FCI', location: { type: 'Point', coordinates: [91.7362, 26.1445] }, address: 'Amingaon, Guwahati, Assam', totalCapacityMT: 2800, currentStockMT: 1850, safeStockLimitMT: 800, status: 'Operational' },

  { code: 'LKO-CHNHT-25', name: 'Lucknow Chinhat Dry Yard', type: 'Dry', location: { type: 'Point', coordinates: [80.9740, 26.8467] }, address: 'Chinhat, Lucknow, Uttar Pradesh', totalCapacityMT: 3100, currentStockMT: 2100, safeStockLimitMT: 950, status: 'Operational' },
  { code: 'KNP-TRANS-26', name: 'Kanpur Transit FCI Depot', type: 'FCI', location: { type: 'Point', coordinates: [80.3319, 26.4499] }, address: 'Panki, Kanpur, Uttar Pradesh', totalCapacityMT: 3400, currentStockMT: 2600, safeStockLimitMT: 1050, status: 'Operational' },
  { code: 'VAR-BAB-27', name: 'Varanasi Babatpur Cold Store', type: 'Cold', location: { type: 'Point', coordinates: [82.9739, 25.3176] }, address: 'Babatpur, Varanasi, Uttar Pradesh', totalCapacityMT: 2200, currentStockMT: 1380, safeStockLimitMT: 650, status: 'Operational' },
  { code: 'PAT-AGRI-28', name: 'Patna Agro Consolidation', type: 'Dry', location: { type: 'Point', coordinates: [85.1376, 25.5941] }, address: 'Bihta, Patna, Bihar', totalCapacityMT: 2600, currentStockMT: 1700, safeStockLimitMT: 750, status: 'Operational' },

  { code: 'AMD-SANAND-29', name: 'Sanand Dry Logistics Park', type: 'Dry', location: { type: 'Point', coordinates: [72.3809, 22.9922] }, address: 'Sanand, Ahmedabad, Gujarat', totalCapacityMT: 3600, currentStockMT: 2450, safeStockLimitMT: 1100, status: 'Operational' },
  { code: 'SUR-HAZ-30', name: 'Hazira Port FCI Yard', type: 'FCI', location: { type: 'Point', coordinates: [72.6512, 21.1069] }, address: 'Hazira, Surat, Gujarat', totalCapacityMT: 4000, currentStockMT: 2900, safeStockLimitMT: 1200, status: 'Operational' },
  { code: 'RAJ-KISH-31', name: 'Rajkot Kishan Dry Hub', type: 'Dry', location: { type: 'Point', coordinates: [70.8022, 22.3039] }, address: 'Rajkot, Gujarat', totalCapacityMT: 2200, currentStockMT: 1280, safeStockLimitMT: 650, status: 'Operational' },
  { code: 'VAD-MAKAR-32', name: 'Vadodara Makarpura Cold Store', type: 'Cold', location: { type: 'Point', coordinates: [73.1812, 22.3072] }, address: 'Makarpura, Vadodara, Gujarat', totalCapacityMT: 2500, currentStockMT: 1420, safeStockLimitMT: 700, status: 'Operational' },

  { code: 'JAI-RING-33', name: 'Jaipur Ring Road Dry Depot', type: 'Dry', location: { type: 'Point', coordinates: [75.7873, 26.9124] }, address: 'Ajmer Road, Jaipur, Rajasthan', totalCapacityMT: 3000, currentStockMT: 2050, safeStockLimitMT: 900, status: 'Operational' },
  { code: 'UDR-VAL-34', name: 'Udaipur Valley Cold Chain', type: 'Cold', location: { type: 'Point', coordinates: [73.7125, 24.5854] }, address: 'Udaipur, Rajasthan', totalCapacityMT: 1900, currentStockMT: 980, safeStockLimitMT: 550, status: 'Operational' },
  { code: 'IND-PTH-35', name: 'Indore Pithampur Agro Hub', type: 'Dry', location: { type: 'Point', coordinates: [75.8577, 22.7196] }, address: 'Pithampur, Indore, Madhya Pradesh', totalCapacityMT: 3200, currentStockMT: 2100, safeStockLimitMT: 900, status: 'Operational' },
  { code: 'BPL-MANDI-36', name: 'Bhopal Mandi FCI Yard', type: 'FCI', location: { type: 'Point', coordinates: [77.4126, 23.2599] }, address: 'Bhopal, Madhya Pradesh', totalCapacityMT: 2800, currentStockMT: 1900, safeStockLimitMT: 820, status: 'Operational' },

  { code: 'CHD-TRI-37', name: 'Chandigarh Tricity Dry Hub', type: 'Dry', location: { type: 'Point', coordinates: [76.7794, 30.7333] }, address: 'Zirakpur Corridor, Chandigarh', totalCapacityMT: 2600, currentStockMT: 1750, safeStockLimitMT: 800, status: 'Operational' },
  { code: 'LUD-FCI-38', name: 'Ludhiana FCI Reserve Depot', type: 'FCI', location: { type: 'Point', coordinates: [75.8573, 30.9010] }, address: 'Ludhiana, Punjab', totalCapacityMT: 3400, currentStockMT: 2500, safeStockLimitMT: 1000, status: 'Operational' },
  { code: 'JAM-SAMBA-39', name: 'Samba Transit Warehouse', type: 'Dry', location: { type: 'Point', coordinates: [75.1349, 32.5630] }, address: 'Samba, Jammu and Kashmir', totalCapacityMT: 1800, currentStockMT: 920, safeStockLimitMT: 500, status: 'Operational' },
  { code: 'SXR-NODE-40', name: 'Srinagar Valley Cold Hub', type: 'Cold', location: { type: 'Point', coordinates: [74.7973, 34.0837] }, address: 'Srinagar, Jammu and Kashmir', totalCapacityMT: 1700, currentStockMT: 830, safeStockLimitMT: 450, status: 'Operational' },
];

const disasterZoneSeedData = [
  {
    name: 'Delhi NCR Flood Simulation Zone',
    hazardType: 'flood',
    severity: 4,
    center: { type: 'Point', coordinates: [77.1025, 28.5562] },
    radiusKm: 20,
    geometry: {
      type: 'Polygon',
      coordinates: [[[77.1025, 28.5562], [77.1225, 28.5562], [77.1225, 28.5762], [77.1025, 28.5762], [77.1025, 28.5562]]],
    },
    blockedRoadNodes: ['ncr-101', 'ncr-102', 'ncr-103'],
    active: true,
    source: 'Seed data',
  },
  {
    name: 'Mumbai Port Cyclone Watch',
    hazardType: 'storm',
    severity: 5,
    center: { type: 'Point', coordinates: [73.0297, 19.0330] },
    radiusKm: 18,
    geometry: {
      type: 'Polygon',
      coordinates: [[[73.0297, 19.0330], [73.0497, 19.0330], [73.0497, 19.0530], [73.0297, 19.0530], [73.0297, 19.0330]]],
    },
    blockedRoadNodes: ['mum-201', 'mum-202'],
    active: true,
    source: 'Seed data',
  },
  {
    name: 'South Peninsula Heat Alert',
    hazardType: 'other',
    severity: 3,
    center: { type: 'Point', coordinates: [80.1548, 13.1143] },
    radiusKm: 16,
    geometry: {
      type: 'Polygon',
      coordinates: [[[80.1548, 13.1143], [80.1748, 13.1143], [80.1748, 13.1343], [80.1548, 13.1343], [80.1548, 13.1143]]],
    },
    blockedRoadNodes: ['chn-301', 'chn-302'],
    active: true,
    source: 'Seed data',
  },
  {
    name: 'Eastern Corridor Roadblock Cluster',
    hazardType: 'roadblock',
    severity: 2,
    center: { type: 'Point', coordinates: [88.3040, 22.6807] },
    radiusKm: 22,
    geometry: {
      type: 'Polygon',
      coordinates: [[[88.3040, 22.6807], [88.3240, 22.6807], [88.3240, 22.7007], [88.3040, 22.7007], [88.3040, 22.6807]]],
    },
    blockedRoadNodes: ['kol-401', 'kol-402', 'kol-403'],
    active: true,
    source: 'Seed data',
  },
  {
    name: 'North Belt Landslide Simulation',
    hazardType: 'landslide',
    severity: 3,
    center: { type: 'Point', coordinates: [75.1349, 32.5630] },
    radiusKm: 14,
    geometry: {
      type: 'Polygon',
      coordinates: [[[75.1349, 32.5630], [75.1549, 32.5630], [75.1549, 32.5830], [75.1349, 32.5830], [75.1349, 32.5630]]],
    },
    blockedRoadNodes: ['jam-501', 'jam-502'],
    active: true,
    source: 'Seed data',
  },
];

async function seedCollection(model, documents, keyField) {
  const operations = documents.map((document) => ({
    updateOne: {
      filter: { [keyField]: document[keyField] },
      update: { $set: document },
      upsert: true,
    },
  }));

  if (operations.length > 0) {
    await model.bulkWrite(operations);
  }
}

async function main() {
  await connectDatabase(process.env.MONGO_URI);

  await seedCollection(Warehouse, warehouseSeedData, 'code');
  await seedCollection(DisasterZone, disasterZoneSeedData, 'name');

  console.log(`Seeded ${warehouseSeedData.length} warehouses and ${disasterZoneSeedData.length} disaster zones.`);
  await Warehouse.db.close();
}

main().catch((error) => {
  console.error('Failed to seed test data:', error);
  process.exit(1);
});
