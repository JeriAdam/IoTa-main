import db from "../../lib/db";

/**
 * Insert flow-based features from data array (from CICFlowMeter JSON output)
 */
export async function insertFlowFeatures(records: any[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} flow feature records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No records to insert");
            return 0;
        }

        await db.flowFeatures.createMany({
            data: records,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} flow feature records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting flow feature records:`, error);
        throw error;
    }
} 
