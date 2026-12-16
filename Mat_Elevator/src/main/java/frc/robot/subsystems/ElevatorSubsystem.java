package frc.robot.subsystems;

import com.revrobotics.PersistMode;
import com.revrobotics.RelativeEncoder;
import com.revrobotics.ResetMode;
import com.revrobotics.spark.SparkLowLevel.MotorType;
import com.revrobotics.spark.SparkMax;
import com.revrobotics.spark.config.SparkBaseConfig.IdleMode;
import com.revrobotics.spark.config.SparkMaxConfig;

import edu.wpi.first.math.MathUtil;
import edu.wpi.first.math.controller.ElevatorFeedforward;
import edu.wpi.first.math.controller.ProfiledPIDController;
import edu.wpi.first.math.trajectory.TrapezoidProfile;
import edu.wpi.first.wpilibj.DriverStation;
import edu.wpi.first.wpilibj.smartdashboard.SmartDashboard;
import edu.wpi.first.wpilibj2.command.SubsystemBase;
import frc.robot.Constants.ElevatorConstants;

public class ElevatorSubsystem extends SubsystemBase {
  private final SparkMax m_elevatorLeader =
      new SparkMax(ElevatorConstants.kElevatorLeaderCanId, MotorType.kBrushless);
  private final SparkMax m_elevatorFollower =
      new SparkMax(ElevatorConstants.kElevatorFollowerCanId, MotorType.kBrushless);

  private final RelativeEncoder m_encoder;

  private final ProfiledPIDController m_pid =
      new ProfiledPIDController(
          ElevatorConstants.kP, 0.0, ElevatorConstants.kD,
          new TrapezoidProfile.Constraints(
              ElevatorConstants.kMaxVelMps, ElevatorConstants.kMaxAccMpss));

  private final ElevatorFeedforward m_ff =
      new ElevatorFeedforward(ElevatorConstants.kS, ElevatorConstants.kG, ElevatorConstants.kV);

  private double m_goalM = 0.0;

  public ElevatorSubsystem() {
    m_encoder = m_elevatorLeader.getEncoder();

    double metersPerRev =
        2.0 * Math.PI * ElevatorConstants.kDrumRadiusM / ElevatorConstants.kGearRatio;

    SparkMaxConfig leaderConfig = new SparkMaxConfig();
    leaderConfig
        .smartCurrentLimit(ElevatorConstants.kCurrentLimitAmps)
        .idleMode(IdleMode.kBrake);
    leaderConfig.encoder
        .positionConversionFactor(metersPerRev)
        .velocityConversionFactor(metersPerRev / 60.0);

    SparkMaxConfig followerConfig = new SparkMaxConfig();
    followerConfig
        .smartCurrentLimit(ElevatorConstants.kCurrentLimitAmps)
        .idleMode(IdleMode.kBrake)
        .follow(m_elevatorLeader, false);

    m_elevatorLeader.configure(leaderConfig, ResetMode.kResetSafeParameters, PersistMode.kPersistParameters);
    m_elevatorFollower.configure(followerConfig, ResetMode.kResetSafeParameters, PersistMode.kPersistParameters);

    m_encoder.setPosition(0.0);
    m_pid.reset(0.0);
  }

  public void setGoal(double meters) {
    m_goalM = MathUtil.clamp(meters, ElevatorConstants.kMinHeightM, ElevatorConstants.kMaxHeightM);
  }

  public double getHeight() {
    return m_encoder.getPosition();
  }

  public boolean isAtGoal() {
    return Math.abs(getHeight() - m_goalM) < 0.02;
  }

  public void stop() {
    m_goalM = getHeight();
    m_pid.reset(getHeight());
    m_elevatorLeader.stopMotor();
  }

  @Override
  public void periodic() {
    double height = getHeight();

    if (DriverStation.isDisabled()) {
      m_goalM = height;
      m_pid.reset(height);
    } else {
      double pidOut = m_pid.calculate(height, m_goalM);
      double ffOut = m_ff.calculate(m_pid.getSetpoint().velocity);
      double volts = MathUtil.clamp(
          pidOut + ffOut, -ElevatorConstants.kMaxVolts, ElevatorConstants.kMaxVolts);

      if (height <= ElevatorConstants.kMinHeightM && volts < 0) volts = 0;
      if (height >= ElevatorConstants.kMaxHeightM && volts > 0) volts = 0;

      m_elevatorLeader.setVoltage(volts);
    }

    SmartDashboard.putNumber("Elevator/Hedef_M", m_goalM);
    SmartDashboard.putNumber("Elevator/Anlik_M", height);
    SmartDashboard.putBoolean("Elevator/Hedefte", isAtGoal());
  }
}